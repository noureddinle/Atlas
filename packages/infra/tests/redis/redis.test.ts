import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Cache } from "../../src/cache/cache.js";
import { HealthRegistry } from "../../src/health/health.js";
import { RedisCacheStore } from "../../src/redis/cache-store.js";
import {
  closeRedis,
  connectRedis,
  createRedisClient,
  redisHealthCheck,
} from "../../src/redis/client.js";
import { RedisRateLimiter } from "../../src/redis/rate-limiter.js";
import { recordingLogger } from "../support/helpers.js";

const REDIS_URL = process.env.INFRA_TEST_REDIS_URL;

describe.skipIf(!REDIS_URL)("Redis adapters", () => {
  const prefix = `infratest:${randomUUID().slice(0, 8)}:`;
  let client: Redis;
  let raw: Redis;

  beforeAll(async () => {
    client = await createRedisClient({
      url: REDIS_URL as string,
      keyPrefix: prefix,
      connectionName: "infra-test",
    });
    await connectRedis(client);
    raw = await createRedisClient({ url: REDIS_URL as string });
    await raw.connect();
  });

  afterAll(async () => {
    const keys = await raw.keys(`${prefix}*`);
    if (keys.length > 0) await raw.del(...keys);
    await closeRedis(client);
    await raw.quit();
  });

  it("caches through Redis with the key prefix and a real TTL", async () => {
    const cache = new Cache({
      store: new RedisCacheStore(client),
      namespace: "links",
      defaultTtlMs: 60_000,
      ttlJitter: 0,
    });
    await cache.set("pl_abc", { amount: 29_950n, currency: "MAD" });
    expect(await cache.get("pl_abc")).toEqual({ amount: 29_950n, currency: "MAD" });
    const pttl = await raw.pttl(`${prefix}links:pl_abc`);
    expect(pttl).toBeGreaterThan(55_000);
    expect(pttl).toBeLessThanOrEqual(60_000);
    await cache.delete("pl_abc");
    expect(await raw.exists(`${prefix}links:pl_abc`)).toBe(0);
  });

  it("enforces the limit atomically across concurrent callers", async () => {
    const limiter = new RedisRateLimiter({
      client,
      name: "login",
      rule: { capacity: 10, refillPerSecond: 0.001 },
      whenUnavailable: "deny",
    });
    const results = await Promise.all(
      Array.from({ length: 100 }, () => limiter.consume("acct-hash-1")),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    const denied = results.find((r) => !r.allowed);
    expect(denied?.retryAfterMs).toBeGreaterThan(0);
    const ttl = await raw.pttl(`${prefix}rl:login:acct-hash-1`);
    expect(ttl).toBeGreaterThan(0);
  });

  it("refills over time", async () => {
    const limiter = new RedisRateLimiter({
      client,
      name: "refill",
      rule: { capacity: 1, refillPerSecond: 20 },
      whenUnavailable: "allow",
    });
    expect((await limiter.consume("k")).allowed).toBe(true);
    expect((await limiter.consume("k")).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((await limiter.consume("k")).allowed).toBe(true);
  });

  it("recovers when the script cache is flushed (NOSCRIPT)", async () => {
    const limiter = new RedisRateLimiter({
      client,
      name: "noscript",
      rule: { capacity: 5, refillPerSecond: 1 },
      whenUnavailable: "deny",
    });
    await limiter.consume("k");
    await raw.script("FLUSH");
    expect((await limiter.consume("k")).allowed).toBe(true);
  });

  it("applies whenUnavailable and the cache fails open when Redis is unreachable", async () => {
    const { logs, logger } = recordingLogger();
    const dead = await createRedisClient({
      url: "redis://127.0.0.1:1",
      connectTimeoutMs: 200,
      logger,
    });
    const deny = new RedisRateLimiter({
      client: dead,
      name: "otp",
      rule: { capacity: 5, refillPerSecond: 1 },
      whenUnavailable: "deny",
      logger,
    });
    const allow = new RedisRateLimiter({
      client: dead,
      name: "api",
      rule: { capacity: 5, refillPerSecond: 1 },
      whenUnavailable: "allow",
      logger,
    });
    expect((await deny.consume("k")).allowed).toBe(false);
    expect((await allow.consume("k")).allowed).toBe(true);

    const cache = new Cache({
      store: new RedisCacheStore(dead),
      namespace: "x",
      defaultTtlMs: 1_000,
      logger,
    });
    expect(await cache.getOrLoad("k", async () => "from-db")).toBe("from-db");
    expect(logs.some((l) => l.msg === "rate limiter unavailable")).toBe(true);

    const health = await new HealthRegistry().register(redisHealthCheck(dead)).report();
    expect(health.status).toBe("degraded");
    dead.disconnect();
  });

  it("a failed connect does not leave a reconnect loop behind", async () => {
    const dead = await createRedisClient({ url: "redis://127.0.0.1:1", connectTimeoutMs: 200 });
    let reconnects = 0;
    dead.on("reconnecting", () => {
      reconnects += 1;
    });
    await expect(connectRedis(dead)).rejects.toThrow();
    const afterFailure = reconnects;
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    // Without the disconnect, retryStrategy would have fired several more attempts by now.
    expect(reconnects).toBe(afterFailure);
  });

  it("reports healthy when reachable", async () => {
    const health = await new HealthRegistry().register(redisHealthCheck(client)).report();
    expect(health.status).toBe("ok");
  });

  it("validates its options", async () => {
    await expect(createRedisClient({ url: "http://nope" })).rejects.toThrow(/redis:\/\//);
    await expect(createRedisClient({ url: "redis://x", keyPrefix: "no-colon" })).rejects.toThrow(
      /keyPrefix/,
    );
    expect(
      () =>
        new RedisRateLimiter({
          client,
          name: "x",
          rule: { capacity: 1, refillPerSecond: 1 },
          whenUnavailable: undefined as unknown as "allow",
        }),
    ).toThrow(/whenUnavailable/);
  });
});
