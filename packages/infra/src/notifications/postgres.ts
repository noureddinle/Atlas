import { Socket } from "node:net";
import { ResourceChangeNotificationSchema } from "@software/contract";
import { Client, type Notification } from "pg";
import { assertArgument, InfraError } from "../shared/errors.js";
import {
  childLogger,
  errorFields,
  type Logger,
  noopLogger,
} from "../shared/logger.js";
import {
  computeBackoff,
  sleep,
  withTimeout,
} from "../shared/time.js";
import type { ResourceChangeHub } from "./hub.js";

export const RESOURCE_CHANGE_CHANNEL = "resource_changes_v1";

export interface PostgresResourceChangeListenerOptions {
  connectionString: string;
  hub: Pick<ResourceChangeHub, "notify" | "wakeAll">;
  logger?: Logger;
}

export class PostgresResourceChangeListener {
  readonly #connectionString: string;
  readonly #hub: PostgresResourceChangeListenerOptions["hub"];
  readonly #logger: Logger;
  readonly #controller = new AbortController();

  #running: Promise<void> | undefined;
  #connected = false;

  constructor(options: PostgresResourceChangeListenerOptions) {
    assertArgument(
      URL.canParse(options.connectionString),
      "A PostgreSQL connection URL is required",
    );

    const protocol = new URL(options.connectionString).protocol;

    assertArgument(
      protocol === "postgres:" || protocol === "postgresql:",
      "A PostgreSQL connection URL is required",
    );

    this.#connectionString = options.connectionString;
    this.#hub = options.hub;
    this.#logger = childLogger(options.logger ?? noopLogger, {
      component: "resource-notifications",
    });
  }

  get connected(): boolean {
    return this.#connected;
  }

  /** Starts in the background; fallback reads continue during outages. */
  start(): void {
    if (this.#controller.signal.aborted) {
      throw new InfraError(
        "shutdown_in_progress",
        "Resource notification listener is closed",
      );
    }

    this.#running ??= this.#run(this.#controller.signal);
  }

  close(): Promise<void> {
    this.#controller.abort();
    return this.#running ?? Promise.resolve();
  }

  async #run(signal: AbortSignal): Promise<void> {
    let attempt = 0;
    let unavailable = false;

    while (!signal.aborted) {
      try {
        await this.#listen(signal, () => {
          attempt = 0;

          if (unavailable) {
            this.#logger.info(
              {},
              "Resource notification connection restored",
            );
          }

          unavailable = false;
        });
      } catch (error) {
        if (signal.aborted) return;

        if (!unavailable) {
          unavailable = true;

          this.#logger.warn(
            errorFields(error),
            "Resource notifications unavailable; retrying",
          );
        }
      }

      if (signal.aborted) return;

      const delay = computeBackoff({
        attempt,
        baseMs: 250,
        maxMs: 5_000,
        jitter: "equal",
      });

      attempt = Math.min(attempt + 1, 10);

      await sleep(delay, signal).catch(() => undefined);
    }
  }

  async #listen(
    signal: AbortSignal,
    onReady: () => void,
  ): Promise<void> {
    const socket = new Socket();

    try {
      const client = new Client({
        connectionString: this.#connectionString,
        application_name: "software-resource-notifications",
        connectionTimeoutMillis: 5_000,
        query_timeout: 5_000,
        statement_timeout: 5_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        stream: () => socket,
      });

      const lost = new AbortController();
      const active = AbortSignal.any([signal, lost.signal]);

      const disconnected = new Promise<void>((resolve) => {
        active.addEventListener("abort", () => resolve(), {
          once: true,
        });
      });

      const stop = () => socket.destroy();
      const onError = (error: Error) => lost.abort(error);

      const onEnd = () =>
        lost.abort(
          new InfraError(
            "backend_unavailable",
            "Resource notification connection ended",
          ),
        );

      const onNotification = (message: Notification) => {
        const payload = message.payload;

        if (
          active.aborted ||
          message.channel !== RESOURCE_CHANGE_CHANNEL ||
          !payload ||
          Buffer.byteLength(payload, "utf8") > 1_024
        ) {
          return;
        }

        let value: unknown;

        try {
          value = JSON.parse(payload);
        } catch {
          return;
        }

        const parsed =
          ResourceChangeNotificationSchema.safeParse(value);

        if (!parsed.success) return;

        const { version: _version, ...target } = parsed.data;

        this.#hub.notify(target);
      };

      client.on("error", onError);
      client.on("end", onEnd);
      client.on("notification", onNotification);
      active.addEventListener("abort", stop, { once: true });

      try {
        active.throwIfAborted();

        await client.connect();
        active.throwIfAborted();

        await client.query(`LISTEN ${RESOURCE_CHANGE_CHANNEL}`);
        active.throwIfAborted();

        this.#connected = true;
        this.#hub.wakeAll();
        onReady();

        await disconnected;
        active.throwIfAborted();
      } finally {
        this.#connected = false;
        lost.abort();
        active.removeEventListener("abort", stop);

        await withTimeout(
          client.end(),
          2_000,
          "Resource notification disconnect",
        ).catch(() => undefined);

        client.off("notification", onNotification);
        client.off("end", onEnd);
        client.off("error", onError);
      }
    } finally {
      socket.destroy();
    }
  }
}