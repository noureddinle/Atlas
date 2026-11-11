import { describe, expect, it } from "vitest";
import { Cache } from "../../src/cache/cache.js";
import { jsonCodec } from "../../src/cache/codec.js";
import { type CacheStore, MemoryCacheStore } from "../../src/cache/store.js";
import { sleep } from "../../src/shared/time.js";
import { FakeClock, recordingLogger } from "../support/helpers.js";

describe("jsonCodec", () => {
  it("round-trips bigint, Date and nested values", () => {
    const value = {
      amount: 12_345_678_901_234_567_890n,
      at: new Date("2026-11-08T10:00:00.000Z"),
      tags: ["a", null],
      n: 1.5,
    };
    const decoded = jsonCodec.decode(jsonCodec.encode(value)) as typeof value;
    expect(decoded).toEqual(value);
    expect(typeof decoded.amount).toBe("bigint");
    expect(decoded.at).toBeInstanceOf(Date);
  });

  it("refuses invalid dates and broken JSON with codec_error", () => {
    expect(() => jsonCodec.encode({ at: new Date("nope") })).toThrow(
      expect.objectContaining({ code: "codec_error" }),
    );
    expect(() => jsonCodec.decode("{oops")).toThrow(
      expect.objectContaining({ code: "codec_error" }),
    );
  });
});

describe("MemoryCacheStore", () => {
  it("expires entries by TTL", async () => {
    const clock = new FakeClock();
    const store = new MemoryCacheStore({ clock });
    await store.set("k", "v", 1_000);
    expect(await store.get("k")).toBe("v");
    clock.advance(1_000);
    expect(await store.get("k")).toBeNull();
  });

  it("evicts the least recently used entry", async () => {
    const store = new MemoryCacheStore({ maxEntries: 2 });
    await store.set("a", "1", 60_000);
    await store.set("b", "2", 60_000);
    await store.get("a"); // a is now most recent
    await store.set("c", "3", 60_000);
    expect(await store.get("b")).toBeNull();
    expect(await store.get("a")).toBe("1");
    expect(await store.get("c")).toBe("3");
  });
});

describe("Cache", () => {
  const make = (
    store: CacheStore = new MemoryCacheStore(),
    extra: Partial<ConstructorParameters<typeof Cache>[0]> = {},
  ) => new Cache({ store, namespace: "merchants", defaultTtlMs: 60_000, ttlJitter: 0, ...extra });

  it("stores typed values under the namespace and distinguishes null from a miss", async () => {
    const store = new MemoryCacheStore();
    const cache = make(store);
    await cache.set("m_1", { name: "Neo Skills", fee: 250n });
    expect(await cache.get("m_1")).toEqual({ name: "Neo Skills", fee: 250n });
    expect(await store.get("merchants:m_1")).not.toBeNull();
    expect(await cache.get("missing")).toBeUndefined();
    await cache.set("gone", null);
    expect(await cache.get("gone")).toBeNull();
    await cache.delete("m_1");
    expect(await cache.get("m_1")).toBeUndefined();
  });

  it("getOrLoad shares one load between concurrent callers", async () => {
    const cache = make();
    let loads = 0;
    const loader = async () => {
      loads += 1;
      await sleep(30);
      return { id: "pl_1" };
    };
    const results = await Promise.all(
      Array.from({ length: 20 }, () => cache.getOrLoad("pl_1", loader)),
    );
    expect(loads).toBe(1);
    expect(results.every((r) => r.id === "pl_1")).toBe(true);
    await cache.getOrLoad("pl_1", loader);
    expect(loads).toBe(1);
  });

  it("does not cache loader errors, and caches null only when asked", async () => {
    const cache = make();
    await expect(
      cache.getOrLoad("x", async () => Promise.reject(new Error("db down"))),
    ).rejects.toThrow("db down");
    let loads = 0;
    const missing = async () => {
      loads += 1;
      return null;
    };
    await cache.getOrLoad("slug-a", missing);
    await cache.getOrLoad("slug-a", missing);
    expect(loads).toBe(2);
    await cache.getOrLoad("slug-b", missing, { cacheNull: true });
    await cache.getOrLoad("slug-b", missing, { cacheNull: true });
    expect(loads).toBe(3);
  });

  it("fails open when the store throws", async () => {
    const broken: CacheStore = {
      kind: "broken",
      get: async () => Promise.reject(new Error("ECONNRESET")),
      set: async () => Promise.reject(new Error("ECONNRESET")),
      delete: async () => Promise.reject(new Error("ECONNRESET")),
    };
    const { logs, logger } = recordingLogger();
    const cache = make(broken, { logger });
    expect(await cache.get("k")).toBeUndefined();
    await expect(cache.set("k", 1)).resolves.toBeUndefined();
    await expect(cache.getOrLoad("k", async () => 42)).resolves.toBe(42);
    expect(logs.some((l) => l.level === "warn")).toBe(true);
  });

  it("drops entries it cannot decode", async () => {
    const store = new MemoryCacheStore();
    await store.set("merchants:bad", "{not json", 60_000);
    const cache = make(store);
    expect(await cache.get("bad")).toBeUndefined();
    expect(await store.get("merchants:bad")).toBeNull();
  });

  it("jitter only ever shortens the TTL", async () => {
    const clock = new FakeClock();
    const store = new MemoryCacheStore({ clock });
    const cache = make(store, { ttlJitter: 0.5, random: () => 0.999 });
    await cache.set("k", 1, 1_000);
    clock.advance(501);
    expect(await cache.get("k")).toBeUndefined();
  });

  it("validates namespaces, keys and values", async () => {
    expect(
      () => new Cache({ store: new MemoryCacheStore(), namespace: "Bad Space", defaultTtlMs: 1 }),
    ).toThrow(/namespace/);
    const cache = make();
    await expect(cache.get("has space")).rejects.toThrow(/Invalid cache key/);
    await expect(cache.set("k", undefined)).rejects.toThrow(/undefined/);
  });
});
