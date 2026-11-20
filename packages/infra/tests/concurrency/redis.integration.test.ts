import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ConcurrencyLimitResult } from "../../src/concurrency/limiter.js";
import { RedisConcurrencyLimiter } from "../../src/concurrency/redis.js";
import { closeRedis, connectRedis, createRedisClient } from "../../src/redis/client.js";
import { sleep } from "../../src/shared/time.js";

const redisUrl = process.env.INFRA_CONCURRENCY_TEST_REDIS_URL;
describe.skipIf(!redisUrl)("Redis concurrency leases", () => {
  let clients: Redis[] = [];
  beforeEach(async () => {
    if (!redisUrl) throw new Error("Missing Redis fixture URL");
    const prefix = `concurrency-test:${randomUUID()}:`;
    clients = await Promise.all(
      [0, 1].map(() => createRedisClient({ url: redisUrl, keyPrefix: prefix })),
    );
    await Promise.all(clients.map(connectRedis));
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => closeRedis(client)));
  });
  function limiter(index = 0, leaseTtlMs = 1000) {
    const client = clients[index];
    if (!client) throw new Error("Missing Redis fixture client");
    return new RedisConcurrencyLimiter({ client, name: "sse", leaseTtlMs });
  }
  async function release(result: ConcurrencyLimitResult) {
    if (result.allowed) await result.lease.release();
  }

  it("shares scope capacity across clients and releases by owner", async () => {
    const first = limiter(0),
      second = limiter(1);
    const held = await first.acquire([{ key: "merchant", capacity: 1 }]);
    expect(held.allowed).toBe(true);
    expect((await second.acquire([{ key: "merchant", capacity: 1 }])).allowed).toBe(false);
    await release(held);
    const next = await second.acquire([{ key: "merchant", capacity: 1 }]);
    expect(next.allowed).toBe(true);
    await release(held);
    expect((await first.acquire([{ key: "merchant", capacity: 1 }])).allowed).toBe(false);
    await release(next);
  });

  it("acquires multiple scopes atomically under contention", async () => {
    const limiters = [limiter(0), limiter(1)];
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        limiters[index % 2]?.acquire([
          { key: "merchant", capacity: 2 },
          { key: `credential:${index}`, capacity: 1 },
        ]),
      ),
    );
    expect(results.filter((result) => result?.allowed)).toHaveLength(2);
    for (const result of results) if (result) await release(result);
    const denied = results.findIndex((result) => result?.allowed === false);
    expect(denied).toBeGreaterThanOrEqual(0);
    const next = await limiter().acquire([
      { key: "merchant", capacity: 2 },
      { key: `credential:${denied}`, capacity: 1 },
    ]);
    expect(next.allowed).toBe(true);
    await release(next);
  });

  it("expires abandoned leases and ignores late release from their former owner", async () => {
    const first = await limiter(0, 100).acquire([{ key: "scope", capacity: 1 }]);
    await sleep(150);
    const replacement = await limiter(1).acquire([{ key: "scope", capacity: 1 }]);
    expect(replacement.allowed).toBe(true);
    await release(first);
    expect((await limiter().acquire([{ key: "scope", capacity: 1 }])).allowed).toBe(false);
    await release(replacement);
  });

  it("does not shorten another client's longer lease TTL", async () => {
    const long = await limiter(0, 1000).acquire([{ key: "scope", capacity: 2 }]);
    const short = await limiter(1, 100).acquire([{ key: "scope", capacity: 2 }]);
    await sleep(150);
    expect((await limiter().acquire([{ key: "scope", capacity: 1 }])).allowed).toBe(false);
    await release(long);
    await release(short);
  });

  it("fails closed when Redis is unavailable", async () => {
    clients[0]?.disconnect();
    await expect(limiter().acquire([{ key: "scope", capacity: 1 }])).rejects.toHaveProperty(
      "code",
      "backend_unavailable",
    );
  });
});
