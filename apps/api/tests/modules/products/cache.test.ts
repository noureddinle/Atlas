import type { ProductResponse } from "@software/contract";
import type { CacheStore } from "@software/infra";
import { MemoryCacheStore } from "@software/infra";
import { describe, expect, it, vi } from "vitest";
import { createProductsCache, type ProductsCache } from "../../../src/modules/products/cache.js";
import { deferred, id, responseFor, scope, target, testCache } from "./helpers.js";

describe("product cache", () => {
  it("shares detail entries across normalized UUID casing", async () => {
    const cache = createProductsCache(testCache());
    const loader = vi.fn(async () => responseFor());
    await expect(cache.getOrLoad(target, loader)).resolves.toEqual(responseFor());
    await expect(
      cache.getOrLoad(
        {
          ...target,
          merchant_id: target.merchant_id.toUpperCase(),
          product_id: target.product_id.toUpperCase(),
        },
        loader,
      ),
    ).resolves.toEqual(responseFor());
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("separates list filters, limits and cursors while sharing equivalent defaults", async () => {
    const cache = createProductsCache(testCache());
    const loader = vi.fn(async () => ({ items: [], nextCursor: null }));
    for (const input of [
      scope,
      { ...scope, limit: 50 },
      { ...scope, limit: 1 },
      { ...scope, active: true },
      { ...scope, active: false },
      { ...scope, after_product_id: id(3) },
    ]) {
      await cache.getOrLoadList(input, loader);
      await cache.getOrLoadList(input, loader);
    }
    expect(loader).toHaveBeenCalledTimes(5);
  });

  it.each([
    { merchant_id: id(4), mode: "test" as const },
    { merchant_id: scope.merchant_id, mode: "live" as const },
  ])("isolates detail and page entries for $merchant_id/$mode", async (other) => {
    const cache = createProductsCache(testCache());
    await cache.getOrLoad(target, async () => responseFor());
    await cache.getOrLoadList(scope, async () => ({
      items: [responseFor().product],
      nextCursor: null,
    }));
    const detail = vi.fn(async () => responseFor(other));
    const expectedPage = { items: [responseFor(other).product], nextCursor: null };
    const page = vi.fn(async () => expectedPage);
    await expect(cache.getOrLoad({ ...target, ...other }, detail)).resolves.toEqual(
      responseFor(other),
    );
    await expect(cache.getOrLoadList(other, page)).resolves.toEqual(expectedPage);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("invalidates every page and detail across cache instances only for the written scope", async () => {
    const store = new MemoryCacheStore();
    const first = createProductsCache(testCache(store));
    const second = createProductsCache(testCache(store));
    const live = { ...target, mode: "live" as const };
    const liveLoader = vi.fn(async () => responseFor({ mode: "live" }));
    const detail = vi.fn(async () => responseFor());
    const page = vi.fn(async () => ({ items: [], nextCursor: null }));

    await first.getOrLoad(target, detail);
    await first.getOrLoad(live, liveLoader);
    await first.getOrLoadList(scope, page);
    await first.getOrLoadList({ ...scope, active: false }, page);
    await second.invalidate(scope);
    await first.getOrLoad(target, detail);
    await first.getOrLoadList(scope, page);
    await first.getOrLoadList({ ...scope, active: false }, page);
    await first.getOrLoad(live, liveLoader);

    expect(detail).toHaveBeenCalledTimes(2);
    expect(page).toHaveBeenCalledTimes(4);
    expect(liveLoader).toHaveBeenCalledTimes(1);
  });

  it.each(["detail", "list"] as const)(
    "cannot refill the current %s entry from a pre-write load",
    async (kind) => {
      const store = new MemoryCacheStore();
      const first = createProductsCache(testCache(store));
      const second = createProductsCache(testCache(store));
      const started = deferred<void>();
      const release = deferred<void>();
      const stale = responseFor({ name: "Before write" });
      const fresh = responseFor({ name: "After write" });
      const read = (cache: ProductsCache, loader: () => Promise<ProductResponse>) =>
        kind === "detail"
          ? cache.getOrLoad(target, loader)
          : cache.getOrLoadList(scope, async () => ({
              items: [(await loader()).product],
              nextCursor: null,
            }));
      const pending = read(first, async () => {
        started.resolve();
        await release.promise;
        return stale;
      });
      try {
        await started.promise;
        await second.invalidate(scope);
        const loaded = await read(second, async () => fresh);
        release.resolve();
        await pending;
        const loader = vi.fn(async () => stale);
        await expect(read(first, loader)).resolves.toEqual(loaded);
        expect(loader).not.toHaveBeenCalled();
      } finally {
        release.resolve();
        await pending;
      }
    },
  );

  it.each([
    { product: {} },
    responseFor({ merchant_id: id(4) }),
    responseFor({ mode: "live" }),
    responseFor({ id: id(3) }),
  ])("reloads a malformed or incorrectly scoped detail entry", async (invalid) => {
    const store = new MemoryCacheStore();
    const actualGet = store.get.bind(store);
    let corrupt = true;
    vi.spyOn(store, "get").mockImplementation(async (key) => {
      if (corrupt && key.includes(":get:")) {
        corrupt = false;
        return JSON.stringify({ v: invalid });
      }
      return actualGet(key);
    });
    const cache = createProductsCache(testCache(store));
    const loader = vi.fn(async () => responseFor());
    await expect(cache.getOrLoad(target, loader)).resolves.toEqual(responseFor());
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it.each([
    { items: [responseFor({ merchant_id: id(4) }).product], nextCursor: null },
    { items: [responseFor({ active: false }).product], nextCursor: null },
    { items: [], nextCursor: id(3) },
  ])("reloads a page that violates its scope, filters or pagination", async (invalid) => {
    const store = new MemoryCacheStore();
    const actualGet = store.get.bind(store);
    let corrupt = true;
    vi.spyOn(store, "get").mockImplementation(async (key) => {
      if (corrupt && key.includes(":list:")) {
        corrupt = false;
        return JSON.stringify({ v: invalid });
      }
      return actualGet(key);
    });
    const cache = createProductsCache(testCache(store));
    const loader = vi.fn(async () => ({ items: [responseFor().product], nextCursor: null }));
    await expect(cache.getOrLoadList({ ...scope, active: true }, loader)).resolves.toEqual({
      items: [responseFor().product],
      nextCursor: null,
    });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("initializes a missing version before loading data even when initialization races a write", async () => {
    const store = new MemoryCacheStore();
    const actualSet = store.set.bind(store);
    const started = deferred<void>();
    const release = deferred<void>();
    let delayInitialization = true;
    vi.spyOn(store, "set").mockImplementation(async (key, value, ttlMs) => {
      if (delayInitialization && key.endsWith(":version")) {
        delayInitialization = false;
        started.resolve();
        await release.promise;
      }
      await actualSet(key, value, ttlMs);
    });
    const first = createProductsCache(testCache(store));
    const second = createProductsCache(testCache(store));
    let current = responseFor({ name: "Before write" });
    const pending = first.getOrLoad(target, async () => current);
    try {
      await started.promise;
      current = responseFor({ name: "After write" });
      await second.invalidate(scope);
      release.resolve();
      await expect(pending).resolves.toEqual(current);
      await expect(second.getOrLoad(target, async () => current)).resolves.toEqual(current);
    } finally {
      release.resolve();
      await pending;
    }
  });

  it("reloads entries when their TTL expires", async () => {
    let now = 0;
    const cache = createProductsCache(
      testCache(new MemoryCacheStore({ clock: { now: () => now } })),
    );
    const loader = vi.fn(async () => responseFor());
    await cache.getOrLoad(target, loader);
    now = 30_000;
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not reuse data when its scope version expires or is evicted", async () => {
    const store = new MemoryCacheStore();
    const cache = createProductsCache(testCache(store));
    const loader = vi.fn(async () => responseFor());
    await cache.getOrLoad(target, loader);
    await store.delete([`api-data-v1:products:v2:${scope.merchant_id}:test:version`]);
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent detail loads and propagates uncached loader failures", async () => {
    const cache = createProductsCache(testCache());
    const failure = new Error("synthetic missing product");
    const rejected = vi.fn(async () => {
      throw failure;
    });
    await expect(cache.getOrLoad(target, rejected)).rejects.toBe(failure);
    await expect(cache.getOrLoad(target, rejected)).rejects.toBe(failure);
    expect(rejected).toHaveBeenCalledTimes(2);
    const loader = vi.fn(async () => responseFor());
    await Promise.all(Array.from({ length: 20 }, () => cache.getOrLoad(target, loader)));
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("falls back to loaders when the cache backend is unavailable", async () => {
    const unavailable = async (): Promise<never> => {
      throw new Error("synthetic cache outage");
    };
    const store: CacheStore = {
      kind: "unavailable",
      get: unavailable,
      set: unavailable,
      delete: unavailable,
    };
    const cache = createProductsCache(testCache(store));
    await expect(cache.getOrLoad(target, async () => responseFor())).resolves.toEqual(
      responseFor(),
    );
    await expect(
      cache.getOrLoadList(scope, async () => ({ items: [], nextCursor: null })),
    ).resolves.toEqual({ items: [], nextCursor: null });
    await expect(cache.invalidate(scope)).resolves.toBeUndefined();
  });
});
