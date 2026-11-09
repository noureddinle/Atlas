import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import {
  assertCost,
  assertRateKey,
  assertRule,
  type RateLimiter,
  type RateLimitResult,
  type TokenBucketRule,
} from "../rate-limit/rate-limit.js";
import { assertArgument } from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";

/**
 * Token bucket in one atomic script. Uses Redis' own clock (TIME), so API
 * instances with drifting clocks still agree. State is a hash with a TTL equal
 * to the time the bucket takes to refill: idle keys disappear on their own.
 *
 * KEYS[1] bucket key; ARGV: capacity, refill per ms, cost.
 * Returns { allowed (0|1), tokens (string), retryAfterMs, resetAfterMs }.
 */
const TOKEN_BUCKET_LUA = `
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local cost = tonumber(ARGV[3])
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local state = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(state[1])
local ts = tonumber(state[2])
if tokens == nil or ts == nil then
  tokens = capacity
  ts = now
end
tokens = math.min(capacity, tokens + math.max(0, now - ts) * rate)
local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'ts', tostring(now))
local reset = math.ceil((capacity - tokens) / rate)
redis.call('PEXPIRE', KEYS[1], math.max(reset, 1000))
local retry = 0
if allowed == 0 then
  retry = math.ceil((cost - tokens) / rate)
end
return { allowed, tostring(tokens), retry, reset }
`;

const TOKEN_BUCKET_SHA = createHash("sha1").update(TOKEN_BUCKET_LUA).digest("hex");

export interface RedisRateLimiterOptions {
  client: Redis;
  rule: TokenBucketRule;
  /** Groups keys, e.g. `login` → `rl:login:<key>`. */
  name: string;
  /**
   * What to answer when Redis cannot be reached. There is no safe default:
   * - `deny` for anything an attacker could brute-force (login, OTP, password reset);
   * - `allow` for fairness limits on the public API, where an outage should not block merchants.
   */
  whenUnavailable: "allow" | "deny";
  logger?: Logger;
}

/** Limits shared by every instance. One round trip per call (EVALSHA, EVAL on first use). */
export class RedisRateLimiter implements RateLimiter {
  readonly #client: Redis;
  readonly #rule: TokenBucketRule;
  readonly #prefix: string;
  readonly #whenUnavailable: "allow" | "deny";
  readonly #logger: Logger;

  constructor(options: RedisRateLimiterOptions) {
    assertRule(options.rule);
    assertArgument(
      /^[a-z0-9][a-z0-9_-]{0,63}$/.test(options.name),
      `Invalid rate limiter name "${options.name}"`,
    );
    assertArgument(
      options.whenUnavailable === "allow" || options.whenUnavailable === "deny",
      'whenUnavailable must be "allow" or "deny"',
    );
    this.#client = options.client;
    this.#rule = options.rule;
    this.#prefix = `rl:${options.name}:`;
    this.#whenUnavailable = options.whenUnavailable;
    this.#logger = childLogger(options.logger ?? noopLogger, { rateLimiter: options.name });
  }

  async consume(key: string, cost = 1): Promise<RateLimitResult> {
    assertRateKey(key);
    assertCost(this.#rule, cost);
    const args = [
      this.#prefix + key,
      this.#rule.capacity,
      this.#rule.refillPerSecond / 1_000,
      cost,
    ] as const;
    let reply: unknown;
    try {
      try {
        reply = await this.#client.evalsha(TOKEN_BUCKET_SHA, 1, ...args);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("NOSCRIPT")) {
          throw error;
        }
        reply = await this.#client.eval(TOKEN_BUCKET_LUA, 1, ...args);
      }
    } catch (error) {
      this.#logger.warn(
        { decision: this.#whenUnavailable, ...errorFields(error) },
        "rate limiter unavailable",
      );
      return this.#whenUnavailable === "allow"
        ? { allowed: true, remaining: 0, retryAfterMs: 0, resetAfterMs: 0 }
        : { allowed: false, remaining: 0, retryAfterMs: 1_000, resetAfterMs: 1_000 };
    }
    return parseReply(reply);
  }
}

function parseReply(reply: unknown): RateLimitResult {
  if (!Array.isArray(reply) || reply.length !== 4) {
    throw new Error("Unexpected token bucket reply");
  }
  const [allowed, tokens, retryAfterMs, resetAfterMs] = reply as [number, string, number, number];
  return {
    allowed: allowed === 1,
    remaining: Math.floor(Number(tokens)),
    retryAfterMs: Number(retryAfterMs),
    resetAfterMs: Number(resetAfterMs),
  };
}
