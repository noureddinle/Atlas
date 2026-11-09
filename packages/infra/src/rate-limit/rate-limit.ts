import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { type Clock, systemClock } from "../shared/time.js";

/**
 * Token bucket: holds up to `capacity` tokens and refills continuously at
 * `refillPerSecond`. `{ capacity: 20, refillPerSecond: 1 }` allows a burst of
 * 20 requests, then one per second.
 */
export interface TokenBucketRule {
  readonly capacity: number;
  readonly refillPerSecond: number;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  /** Whole tokens left after this call. */
  readonly remaining: number;
  /** When denied: how long until `cost` tokens are available (for `Retry-After`). 0 when allowed. */
  readonly retryAfterMs: number;
  /** How long until the bucket is full again. */
  readonly resetAfterMs: number;
}

export interface RateLimiter {
  /** Takes `cost` tokens (default 1) from the bucket for `key` if it has them. */
  consume(key: string, cost?: number): Promise<RateLimitResult>;
}

export function assertRule(rule: TokenBucketRule): void {
  assertPositiveInteger(rule.capacity, "capacity");
  assertArgument(
    Number.isFinite(rule.refillPerSecond) && rule.refillPerSecond > 0,
    "refillPerSecond must be a positive number",
  );
}

export function assertCost(rule: TokenBucketRule, cost: number): void {
  assertPositiveInteger(cost, "cost");
  if (cost > rule.capacity) {
    throw new InfraError(
      "invalid_argument",
      `cost ${cost} exceeds bucket capacity ${rule.capacity}`,
    );
  }
}

const RATE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_.\-@]{0,199}$/;

/**
 * Rate-limit keys are often built from user input (an email, an IP). Hash
 * personal data before it becomes a key, e.g. with the crypto package's blind
 * index, so it never sits in Redis in clear text.
 */
export function assertRateKey(key: string): void {
  assertArgument(RATE_KEY_PATTERN.test(key), "Invalid rate-limit key");
}

/** Pure token-bucket step, shared by the memory limiter and mirrored by the Redis script. */
export function takeTokens(
  state: { tokens: number; updatedAt: number } | undefined,
  rule: TokenBucketRule,
  cost: number,
  now: number,
): { state: { tokens: number; updatedAt: number }; result: RateLimitResult } {
  const ratePerMs = rule.refillPerSecond / 1_000;
  const previous = state ?? { tokens: rule.capacity, updatedAt: now };
  const elapsed = Math.max(0, now - previous.updatedAt);
  const available = Math.min(rule.capacity, previous.tokens + elapsed * ratePerMs);
  const allowed = available >= cost;
  const tokens = allowed ? available - cost : available;
  return {
    state: { tokens, updatedAt: now },
    result: {
      allowed,
      remaining: Math.floor(tokens),
      retryAfterMs: allowed ? 0 : Math.ceil((cost - tokens) / ratePerMs),
      resetAfterMs: Math.ceil((rule.capacity - tokens) / ratePerMs),
    },
  };
}

export interface MemoryRateLimiterOptions {
  rule: TokenBucketRule;
  /** Oldest buckets are dropped beyond this; a dropped bucket restarts full. @default 50000 */
  maxKeys?: number;
  clock?: Clock;
}

/**
 * Per-process limiter. Behind N instances the effective limit is N times the
 * rule, so use `RedisRateLimiter` for anything security-relevant (logins, OTP).
 */
export class MemoryRateLimiter implements RateLimiter {
  readonly #rule: TokenBucketRule;
  readonly #buckets = new Map<string, { tokens: number; updatedAt: number }>();
  readonly #maxKeys: number;
  readonly #clock: Clock;

  constructor(options: MemoryRateLimiterOptions) {
    assertRule(options.rule);
    this.#rule = options.rule;
    this.#maxKeys = options.maxKeys ?? 50_000;
    assertPositiveInteger(this.#maxKeys, "maxKeys");
    this.#clock = options.clock ?? systemClock;
  }

  async consume(key: string, cost = 1): Promise<RateLimitResult> {
    assertRateKey(key);
    assertCost(this.#rule, cost);
    const { state, result } = takeTokens(
      this.#buckets.get(key),
      this.#rule,
      cost,
      this.#clock.now(),
    );
    this.#buckets.delete(key);
    this.#buckets.set(key, state);
    while (this.#buckets.size > this.#maxKeys) {
      this.#buckets.delete(this.#buckets.keys().next().value as string);
    }
    return result;
  }
}
