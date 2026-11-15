import type { Redis } from "ioredis";
import { assertArgument, InfraError } from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";
import { computeBackoff, sleep } from "../shared/time.js";
import { resourceChangeRedisChannel } from "./channel.js";
import type { ResourceChangeHub } from "./hub.js";
import { parseResourceChange } from "./message.js";

export interface RedisResourceChangeListenerOptions {
  /** Dedicated lazy client. This listener owns its connection and shutdown. */
  client: Redis;
  hub: Pick<ResourceChangeHub, "notify" | "wakeAll">;
  logger?: Logger;
}

export class RedisResourceChangeListener {
  readonly #client: Redis;
  readonly #hub: RedisResourceChangeListenerOptions["hub"];
  readonly #logger: Logger;
  readonly #channel: string;
  readonly #controller = new AbortController();
  #running: Promise<void> | undefined;
  #connected = false;

  constructor({ client, hub, logger = noopLogger }: RedisResourceChangeListenerOptions) {
    assertArgument(client.status === "wait", "Notification Redis client must be lazy and unused");
    this.#client = client;
    this.#hub = hub;
    this.#logger = childLogger(logger, { component: "redis-resource-notifications" });
    this.#channel = resourceChangeRedisChannel(client.options);
  }

  get connected(): boolean {
    return this.#connected;
  }

  start(): void {
    if (this.#controller.signal.aborted) {
      throw new InfraError("shutdown_in_progress", "Resource notification listener is closed");
    }
    this.#running ??= this.#run(this.#controller.signal);
  }

  close(): Promise<void> {
    this.#controller.abort();
    this.#client.disconnect();
    return this.#running ?? Promise.resolve();
  }

  async #run(signal: AbortSignal): Promise<void> {
    let attempt = 0;
    let unavailable = false;
    while (!signal.aborted) {
      try {
        await this.#listen(signal, () => {
          attempt = 0;
          if (unavailable) this.#logger.info({}, "Redis resource notifications restored");
          unavailable = false;
        });
      } catch (error) {
        if (signal.aborted) return;
        if (!unavailable) {
          unavailable = true;
          this.#logger.warn(
            errorFields(error),
            "Redis resource notifications unavailable; retrying",
          );
        }
      }
      if (signal.aborted) return;
      const delay = computeBackoff({ attempt, baseMs: 250, maxMs: 5_000, jitter: "equal" });
      attempt = Math.min(attempt + 1, 10);
      await sleep(delay, signal).catch(() => undefined);
    }
  }

  async #listen(signal: AbortSignal, onReady: () => void): Promise<void> {
    const client = this.#client;
    const lost = new AbortController();
    const active = AbortSignal.any([signal, lost.signal]);
    let release = () => {};
    const disconnected = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stop = () => {
      client.disconnect();
      release();
    };
    const onError = (error: Error) => lost.abort(error);
    const onClose = () =>
      lost.abort(new InfraError("backend_unavailable", "Redis notification connection ended"));
    const onMessage = (channel: string, payload: string) => {
      if (active.aborted || channel !== this.#channel) return;
      const target = parseResourceChange(payload);
      if (target) this.#hub.notify(target);
    };
    client.on("error", onError);
    client.on("close", onClose);
    client.on("message", onMessage);
    active.addEventListener("abort", stop, { once: true });
    try {
      active.throwIfAborted();
      await client.connect();
      active.throwIfAborted();
      await client.subscribe(this.#channel);
      active.throwIfAborted();
      this.#connected = true;
      this.#hub.wakeAll();
      onReady();
      await disconnected;
      active.throwIfAborted();
    } finally {
      this.#connected = false;
      client.disconnect();
      active.removeEventListener("abort", stop);
      client.off("error", onError);
      client.off("close", onClose);
      client.off("message", onMessage);
    }
  }
}
