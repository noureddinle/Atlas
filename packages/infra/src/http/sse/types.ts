import type { ServerResponse } from "node:http";

export const DEFAULT_SSE_MAX_DURATION_MS = 60_000;

export interface SseMessage<T = unknown> {
  data: T;
  event?: string;
  id?: string;
  retryMs?: number;
}

export interface SseStreamOptions {
  response: ServerResponse;

  /** Application shutdown or request cancellation. */
  signal?: AbortSignal;

  heartbeatIntervalMs?: number;

  /** Maximum lifetime of this connection. */
  maxDurationMs?: number;

  /** Maximum wait for a slow client to accept buffered output. */
  writeTimeoutMs?: number;

  /** Maximum UTF-8 size of one encoded frame. */
  maxFrameBytes?: number;
}

export interface SseStream<T = unknown> {
  /** Aborted when the connection closes, expires, or is cancelled. */
  readonly signal: AbortSignal;

  /** Resolves when output is accepted, respecting backpressure. */
  send(message: SseMessage<T>): Promise<void>;

  /** Ends this connection and releases its listeners and timers. */
  close(): void;
}
