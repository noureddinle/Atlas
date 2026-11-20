import { type AtlasClientConfig, resolveTimeoutMs } from "../client/config.js";
import type { AtlasRequestOptions } from "../client/options.js";
import { AtlasError, AtlasTransportError } from "./errors.js";
import { readJsonResponse } from "./response.js";

export interface HttpRequest {
  readonly method: "GET" | "POST" | "PATCH" | "DELETE";
  readonly path: string;
  readonly query?: Readonly<Record<string, string | number | boolean | undefined>>;
  readonly body?: unknown;
}

export class HttpTransport {
  readonly #config: AtlasClientConfig;
  readonly #prefix: string;

  constructor(config: AtlasClientConfig) {
    this.#config = config;
    this.#prefix = `/v1/merchants/${encodeURIComponent(config.merchantId)}/${config.mode}/`;
  }

  async request<T>(input: HttpRequest, options: AtlasRequestOptions = {}): Promise<T> {
    const url = this.#resolveUrl(input);
    const timeoutMs = resolveTimeoutMs(options.timeoutMs ?? this.#config.timeoutMs);

    if (input.method === "GET" && input.body !== undefined) {
      throw new TypeError("GET requests cannot contain a body.");
    }

    const body = input.body === undefined ? undefined : JSON.stringify(input.body);
    if (input.body !== undefined && body === undefined) {
      throw new TypeError("Request body must be JSON serializable.");
    }

    const headers = new Headers({
      accept: "application/json",
      authorization: `Bearer ${this.#config.apiKey}`,
    });
    if (body !== undefined) headers.set("content-type", "application/json");

    const idempotencyKey =
      options.idempotencyKey ??
      (input.method === "GET" ? undefined : globalThis.crypto.randomUUID());

    if (idempotencyKey !== undefined) {
      if (typeof idempotencyKey !== "string" || !/^[!-~]{1,255}$/.test(idempotencyKey)) {
        throw new TypeError(
          "idempotencyKey must contain 1–255 printable ASCII characters without spaces.",
        );
      }
      headers.set("idempotency-key", idempotencyKey);
    }

    const deadline = new AbortController();
    const timeoutReason = new Error("Atlas request timed out.");
    const signal = options.signal
      ? AbortSignal.any([options.signal, deadline.signal])
      : deadline.signal;
    const timer = setTimeout(() => deadline.abort(timeoutReason), timeoutMs);

    let onAbort: (() => void) | undefined;
    const canceled = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) onAbort();
    });

    const send = async (): Promise<T> => {
      signal.throwIfAborted();

      const response = await this.#config.fetch(url, {
        method: input.method,
        headers,
        signal,
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        ...(body === undefined ? {} : { body }),
      });

      if (signal.aborted) {
        await response.body?.cancel();
        signal.throwIfAborted();
      }

      return readJsonResponse<T>(response);
    };

    try {
      return await Promise.race([send(), canceled]);
    } catch (cause) {
      if (cause instanceof AtlasError) throw cause;

      if (signal.aborted) {
        const timedOut = signal.reason === timeoutReason;
        throw new AtlasTransportError(
          timedOut ? "timeout" : "aborted",
          timedOut ? "Atlas request timed out." : "Atlas request was canceled.",
          { cause },
        );
      }

      throw new AtlasTransportError("network_error", "Could not complete the Atlas request.", {
        cause,
      });
    } finally {
      clearTimeout(timer);
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
  }

  #resolveUrl(input: HttpRequest): URL {
    const { path, query } = input;

    if (typeof path !== "string" || !path || path.startsWith("/") || /[\\?#]/.test(path)) {
      throw new TypeError("Request path must be a relative resource path.");
    }

    const url = new URL(`${this.#prefix}${path}`, this.#config.baseUrl);
    if (url.origin !== this.#config.baseUrl || !url.pathname.startsWith(this.#prefix)) {
      throw new TypeError("Request path must remain within the configured merchant and mode.");
    }

    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined) continue;
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new TypeError("Query numbers must be finite.");
      }
      url.searchParams.set(key, String(value));
    }

    return url;
  }
}