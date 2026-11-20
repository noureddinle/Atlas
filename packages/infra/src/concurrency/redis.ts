import { createHash, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { assertArgument, InfraError } from "../shared/errors.js";
import {
  type ConcurrencyLimit,
  type ConcurrencyLimiter,
  type ConcurrencyLimitResult,
  validateConcurrencyLimits,
  validateLeaseTtl,
} from "./limiter.js";

const ACQUIRE_LUA = `
local ttl = tonumber(ARGV[1])
local lease = ARGV[2]
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local retry = 0
for i, key in ipairs(KEYS) do
  redis.call('ZREMRANGEBYSCORE', key, '-inf', now)
  local own = redis.call('ZSCORE', key, lease)
  if not own and redis.call('ZCARD', key) >= tonumber(ARGV[i + 2]) then
    local first = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    retry = math.max(retry, tonumber(first[2]) - now)
  end
end
if retry > 0 then return {0, retry} end
for _, key in ipairs(KEYS) do
  redis.call('ZADD', key, now + ttl, lease)
  local last = redis.call('ZREVRANGE', key, 0, 0, 'WITHSCORES')
  redis.call('PEXPIREAT', key, tonumber(last[2]))
end
return {1, 0}
`;

const RELEASE_LUA = `
for _, key in ipairs(KEYS) do
  redis.call('ZREM', key, ARGV[1])
  if redis.call('ZCARD', key) == 0 then redis.call('DEL', key) end
end
return 1
`;
const ACQUIRE_SHA = createHash("sha1").update(ACQUIRE_LUA).digest("hex");
const RELEASE_SHA = createHash("sha1").update(RELEASE_LUA).digest("hex");

export interface RedisConcurrencyLimiterOptions {
  client: Redis;
  name: string;
  leaseTtlMs: number;
}

export class RedisConcurrencyLimiter implements ConcurrencyLimiter {
  readonly leaseTtlMs: number;
  readonly #client: Redis;
  readonly #prefix: string;

  constructor(options: RedisConcurrencyLimiterOptions) {
    validateLeaseTtl(options.leaseTtlMs);
    assertArgument(
      /^[a-z0-9][a-z0-9_-]{0,63}$/.test(options.name),
      "Invalid concurrency limiter name",
    );
    this.leaseTtlMs = options.leaseTtlMs;
    this.#client = options.client;
    // All scopes in an atomic acquisition share a Redis hash slot.
    this.#prefix = `cl:{${options.name}}:`;
  }

  async #run(
    script: string,
    sha: string,
    keys: string[],
    args: Array<string | number>,
  ): Promise<unknown> {
    try {
      try {
        return await this.#client.evalsha(sha, keys.length, ...keys, ...args);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("NOSCRIPT")) throw error;
        return await this.#client.eval(script, keys.length, ...keys, ...args);
      }
    } catch (cause) {
      throw new InfraError("backend_unavailable", "Concurrency backend is unavailable", { cause });
    }
  }

  async acquire(input: readonly ConcurrencyLimit[]): Promise<ConcurrencyLimitResult> {
    const limits = validateConcurrencyLimits(input);
    const id = randomUUID();
    const keys = limits.map(({ key }) => this.#prefix + key);
    const result = await this.#run(ACQUIRE_LUA, ACQUIRE_SHA, keys, [
      this.leaseTtlMs,
      id,
      ...limits.map(({ capacity }) => capacity),
    ]);
    if (
      !Array.isArray(result) ||
      result.length !== 2 ||
      (result[0] !== 0 && result[0] !== 1) ||
      !Number.isSafeInteger(result[1]) ||
      result[1] < 0 ||
      (result[0] === 0 && result[1] === 0)
    ) {
      throw new InfraError("backend_unavailable", "Invalid concurrency backend reply");
    }
    if (result[0] === 0) return { allowed: false, retryAfterMs: result[1] as number };
    let releasing: Promise<void> | undefined;
    return {
      allowed: true,
      lease: {
        release: () => {
          releasing ??= this.#run(RELEASE_LUA, RELEASE_SHA, keys, [id]).then(() => undefined);
          return releasing;
        },
      },
    };
  }
}
