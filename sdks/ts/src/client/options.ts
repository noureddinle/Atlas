export interface AtlasClientOptions {
  /** Atlas API base URL, for example http://localhost:3000. */
  readonly baseUrl: string;

  /** Merchant API key. Keep this on your server. */
  readonly apiKey: string;

  /** Merchant whose resources this client accesses. */
  readonly merchantId: string;

  /** Environment used for every resource request. */
  readonly mode: "test" | "live";

  /** Default request timeout in milliseconds. */
  readonly timeoutMs?: number;

  /** Custom fetch implementation for testing or instrumentation. */
  readonly fetch?: typeof globalThis.fetch;
}

export interface AtlasRequestOptions {
  /** Stable key identifying one logical mutation. */
  readonly idempotencyKey?: string;

  /** Cancels this request when aborted. */
  readonly signal?: AbortSignal;

  /** Overrides the client timeout for this request. */
  readonly timeoutMs?: number;
}