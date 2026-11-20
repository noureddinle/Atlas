import { randomUUID } from "node:crypto";
import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { type Clock, systemClock } from "../shared/time.js";

export interface ConcurrencyLimit {
  readonly key: string;
  readonly capacity: number;
}

/** The operation must finish before the limiter's lease TTL. */
export interface ConcurrencyLease {
  release(): Promise<void>;
}

export type ConcurrencyLimitResult =
  | { readonly allowed: true; readonly lease: ConcurrencyLease }
  | { readonly allowed: false; readonly retryAfterMs: number };

export interface ConcurrencyLimiter {
  readonly leaseTtlMs: number;
  /** Acquires every scope together, or acquires none. */
  acquire(limits: readonly ConcurrencyLimit[]): Promise<ConcurrencyLimitResult>;
}

export function validateConcurrencyLimits(limits: readonly ConcurrencyLimit[]): ConcurrencyLimit[] {
  assertArgument(
    Array.isArray(limits) && limits.length > 0 && limits.length <= 16,
    "Expected 1–16 concurrency scopes",
  );
  const seen = new Set<string>();
  return limits.map(({ key, capacity }) => {
    assertArgument(
      typeof key === "string" && /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,199}$/.test(key),
      "Invalid concurrency key",
    );
    assertArgument(!seen.has(key), "Duplicate concurrency scope");
    assertPositiveInteger(capacity, "capacity");
    seen.add(key);
    return { key, capacity };
  });
}

export function validateLeaseTtl(value: number): void {
  assertPositiveInteger(value, "leaseTtlMs");
  assertArgument(value <= 86_400_000, "Concurrency leases cannot exceed one day");
}

export interface MemoryConcurrencyLimiterOptions {
  leaseTtlMs: number;
  maxKeys?: number;
  clock?: Clock;
}

export class MemoryConcurrencyLimiter implements ConcurrencyLimiter {
  readonly leaseTtlMs: number;
  readonly #maxKeys: number;
  readonly #clock: Clock;
  readonly #buckets = new Map<string, Map<string, number>>();

  constructor(options: MemoryConcurrencyLimiterOptions) {
    validateLeaseTtl(options.leaseTtlMs);
    this.leaseTtlMs = options.leaseTtlMs;
    this.#maxKeys = options.maxKeys ?? 10_000;
    assertPositiveInteger(this.#maxKeys, "maxKeys");
    this.#clock = options.clock ?? systemClock;
  }

  #prune(key: string, now: number): void {
    const bucket = this.#buckets.get(key);
    if (!bucket) return;
    for (const [id, expiresAt] of bucket) if (expiresAt <= now) bucket.delete(id);
    if (bucket.size === 0) this.#buckets.delete(key);
  }

  async acquire(input: readonly ConcurrencyLimit[]): Promise<ConcurrencyLimitResult> {
    const limits = validateConcurrencyLimits(input);
    const now = this.#clock.now();
    assertArgument(Number.isSafeInteger(now) && now >= 0, "Invalid concurrency clock");
    let retryAfterMs = 0;
    for (const { key, capacity } of limits) {
      this.#prune(key, now);
      const bucket = this.#buckets.get(key);
      if (bucket && bucket.size >= capacity) {
        let earliest = Number.POSITIVE_INFINITY;
        for (const expiresAt of bucket.values()) earliest = Math.min(earliest, expiresAt);
        retryAfterMs = Math.max(retryAfterMs, earliest - now);
      }
    }
    if (retryAfterMs > 0) return { allowed: false, retryAfterMs };

    let missing = limits.filter(({ key }) => !this.#buckets.has(key)).length;
    if (this.#buckets.size + missing > this.#maxKeys) {
      for (const key of this.#buckets.keys()) this.#prune(key, now);
      missing = limits.filter(({ key }) => !this.#buckets.has(key)).length;
      if (this.#buckets.size + missing > this.#maxKeys) {
        throw new InfraError("backend_unavailable", "Concurrency storage capacity is exhausted");
      }
    }

    const id = randomUUID();
    for (const { key } of limits) {
      const bucket = this.#buckets.get(key) ?? new Map<string, number>();
      bucket.set(id, now + this.leaseTtlMs);
      this.#buckets.set(key, bucket);
    }
    let released = false;
    return {
      allowed: true,
      lease: {
        release: async () => {
          if (released) return;
          released = true;
          for (const { key } of limits) {
            const bucket = this.#buckets.get(key);
            bucket?.delete(id);
            if (bucket?.size === 0) this.#buckets.delete(key);
          }
        },
      },
    };
  }
}
