import { assertArgument, assertNonNegativeInteger, InfraError } from "./errors.js";

/** Injectable clock so tests never depend on wall time. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export type Jitter = "full" | "equal" | "none";

export interface BackoffOptions {
  /** Zero-based attempt number: 0 is the first retry. */
  attempt: number;
  baseMs: number;
  maxMs: number;
  /**
   * `full` picks uniformly in [0, delay]; `equal` in [delay/2, delay]; `none`
   * returns the exponential delay as is. Full jitter spreads retries best when
   * many workers fail at the same moment (a database restart, a Redis failover).
   */
  jitter?: Jitter;
  random?: () => number;
}

/** Capped exponential backoff: min(maxMs, baseMs * 2^attempt), then jittered. */
export function computeBackoff(options: BackoffOptions): number {
  const { attempt, baseMs, maxMs, jitter = "full", random = Math.random } = options;
  assertNonNegativeInteger(attempt, "attempt");
  assertNonNegativeInteger(baseMs, "baseMs");
  assertNonNegativeInteger(maxMs, "maxMs");
  assertArgument(maxMs >= baseMs, "maxMs must be >= baseMs");

  // 2^31 overflows nothing in float math, but cap the exponent anyway so huge
  // attempt counts stay cheap and exact.
  const exponential = Math.min(maxMs, baseMs * 2 ** Math.min(attempt, 31));
  switch (jitter) {
    case "none":
      return exponential;
    case "equal":
      return Math.floor(exponential / 2 + random() * (exponential / 2));
    case "full":
      return Math.floor(random() * exponential);
  }
}

/** Resolves after `ms`, or rejects with the signal's reason as soon as it aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(abortReason(signal));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortReason(signal as AbortSignal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Rejects with an `InfraError("timeout")` if `promise` has not settled after `ms`. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new InfraError("timeout", `${what} timed out after ${ms}ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new InfraError("shutdown_in_progress", "Aborted");
}
