import { randomUUID } from "node:crypto";
import { closeRedis, connectRedis, createRedisClient } from "@software/infra";
import type { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredCache, type ManagedCache } from "../../../src/bootstrap/index.js";
import { createPlansCache } from "../../../src/modules/plans/cache.js";
import { deferred, responseFor, scope, target } from "./helpers.js";

const REDIS_URL = process.env.PLANS_TEST_REDIS_URL;

describe.skipIf(!REDIS_URL)("plan cache through configured Redis clients", () => {
  const testScope = { ...scope, merchant_id: randomUUID() };
  const testTarget = { ...target, ...testScope };
  const prefix = [
    "software",
    "test",
    "api-data-v1",
    "plans",
    "v1",
    testScope.merchant_id,
    testScope.mode,
    testScope.product_id,
    "",
  ].join(":");
  let first: ManagedCache;
  let second: ManagedCache;
  let raw: Redis;

  async function keys(): Promise<string[]> {
    const found: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = await raw.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
      found.push(...batch);
      cursor = next;
    } while (cursor !== "0");
    return found;
  }

  beforeAll(async () => {
    const config = { NODE_ENV: "test" as const, REDIS_URL };
    first = await createConfiguredCache(config);
    second = await createConfiguredCache(config);
    raw = await createRedisClient({ url: REDIS_URL as string });
    await connectRedis(raw);
  });

  beforeEach(async () => {
    await createPlansCache(first.cache).invalidate(testScope);
  });

  afterAll(async () => {
    try {
      if (raw) {
        const owned = await keys();
        if (owned.length > 0) await raw.del(...owned);
      }
    } finally {
      await Promise.all([first?.close(), second?.close(), raw && closeRedis(raw)]);
    }
  });

  it("shares detail and page entries, applies TTLs and invalidates across clients", async () => {
    const one = createPlansCache(first.cache);
    const two = createPlansCache(second.cache);
    const before = responseFor({ ...testScope, name: "Before write" });
    const after = responseFor({ ...testScope, name: "After write" });
    const detail = vi.fn(async () => before);
    const page = vi.fn(async () => ({ items: [before.plan], nextCursor: null }));
    const input = { ...testScope, active: true, limit: 1 };
    await one.getOrLoad(testTarget, detail);
    await two.getOrLoad(testTarget, detail);
    await one.getOrLoadList(input, page);
    await two.getOrLoadList(input, page);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledTimes(1);

    const dataKeys = (await keys()).filter((key) => !key.endsWith(":version"));
    expect(dataKeys).toHaveLength(2);
    for (const key of dataKeys) {
      const ttl = await raw.pttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(30_000);
    }

    await two.invalidate(testScope);
    await expect(one.getOrLoad(testTarget, async () => after)).resolves.toEqual(after);
    await expect(
      one.getOrLoadList(input, async () => ({ items: [after.plan], nextCursor: null })),
    ).resolves.toEqual({ items: [after.plan], nextCursor: null });
    await expect(two.getOrLoad(testTarget, detail)).resolves.toEqual(after);
    expect(detail).toHaveBeenCalledTimes(1);
  });

  it("keeps an in-flight load from refilling the active version after invalidation", async () => {
    const one = createPlansCache(first.cache);
    const two = createPlansCache(second.cache);
    const started = deferred<void>();
    const release = deferred<void>();
    const stale = responseFor({ ...testScope, name: "Before write" });
    const fresh = responseFor({ ...testScope, name: "After write" });
    const pending = one.getOrLoad(testTarget, async () => {
      started.resolve();
      await release.promise;
      return stale;
    });
    try {
      await started.promise;
      await two.invalidate(testScope);
      await expect(two.getOrLoad(testTarget, async () => fresh)).resolves.toEqual(fresh);
      release.resolve();
      await pending;
      const loader = vi.fn(async () => stale);
      await expect(one.getOrLoad(testTarget, loader)).resolves.toEqual(fresh);
      expect(loader).not.toHaveBeenCalled();
    } finally {
      release.resolve();
      await pending;
    }
  });
});
