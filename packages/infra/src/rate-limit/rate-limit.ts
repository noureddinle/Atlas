import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { type Clock, systemClock } from "../shared/time.js";

export interface TokenBucketRule {
  readonly capacity: number;
  readonly refillPerSecond: number;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterMs: number;
  readonly resetAfterMs: number;
}

export interface RateLimiter {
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
  maxKeys?: number;
  clock?: Clock;
}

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
