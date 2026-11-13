import type { PriceResponse } from "@software/contract";
import type { CacheStore } from "@software/infra";
import { MemoryCacheStore } from "@software/infra";
import { describe, expect, it, vi } from "vitest";
import { createPricesCache, type PricesCache } from "../../../src/modules/prices/cache.js";
import { deferred, id, responseFor, scope, target, testCache } from "./helpers.js";

describe("price cache", () => {
  it("shares detail entries across normalized UUID casing", async () => {
    const cache = createPricesCache(testCache());
    const loader = vi.fn(async () => responseFor());
    await expect(cache.getOrLoad(target, loader)).resolves.toEqual(responseFor());
    await expect(
      cache.getOrLoad(
        {
          ...target,
          merchant_id: target.merchant_id.toUpperCase(),
          product_id: target.product_id.toUpperCase(),
          price_id: target.price_id.toUpperCase(),
        },
        loader,
      ),
    ).resolves.toEqual(responseFor());
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("separates list filters, limits and cursors while sharing equivalent defaults", async () => {
    const cache = createPricesCache(testCache());
    const loader = vi.fn(async () => ({ items: [], nextCursor: null }));
    for (const input of [
      scope,
      { ...scope, limit: 50 },
      { ...scope, limit: 1 },
      { ...scope, active: true },
      { ...scope, active: false },
      { ...scope, after_price_id: id(3) },
      { ...scope, plan_id: id(30) },
      { ...scope, plan_id: id(31) },
      { ...scope, pricing_type: "one_time" as const },
      { ...scope, pricing_type: "recurring" as const },
    ]) {
      await cache.getOrLoadList(input, loader);
      await cache.getOrLoadList(input, loader);
    }
    expect(loader).toHaveBeenCalledTimes(9);
  });

  it("normalizes plan-filter and cursor UUID casing without combining different filters", async () => {
    const cache = createPricesCache(testCache());
    const loader = vi.fn(async () => ({ items: [], nextCursor: null }));
    const input = { ...scope, plan_id: id(30), after_price_id: id(3) };
    await cache.getOrLoadList(input, loader);
    await cache.getOrLoadList(
      {
        ...input,
        plan_id: input.plan_id.toUpperCase(),
        after_price_id: input.after_price_id.toUpperCase(),
      },
      loader,
    );
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("round-trips one-time prices with exact int64 amounts and null billing terms", async () => {
    const cache = createPricesCache(testCache());
    const expected = responseFor({
      pricing_type: "one_time",
      billing_interval: null,
      interval_count: null,
      plan_id: null,
      unit_amount_minor: 9223372036854775807n,
    });
    const loader = vi.fn(async () => expected);
    await cache.getOrLoad(target, loader);
    await expect(cache.getOrLoad(target, loader)).resolves.toEqual(expected);
    expect(expected.price.unitAmountMinor).toBe("9223372036854775807");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...scope, merchant_id: id(4) },
    { ...scope, mode: "live" as const },
    { ...scope, product_id: id(9) },
  ])("isolates detail and page entries for $merchant_id/$mode/$product_id", async (other) => {
    const cache = createPricesCache(testCache());
    await cache.getOrLoad(target, async () => responseFor());
    await cache.getOrLoadList(scope, async () => ({
      items: [responseFor().price],
      nextCursor: null,
    }));
    const detail = vi.fn(async () => responseFor(other));
    const expectedPage = { items: [responseFor(other).price], nextCursor: null };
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
    const first = createPricesCache(testCache(store));
    const second = createPricesCache(testCache(store));
    const live = { ...target, mode: "live" as const };
    const liveLoader = vi.fn(async () => responseFor({ mode: "live" }));
    const otherProduct = { ...target, product_id: id(9), price_id: id(21) };
    const otherProductLoader = vi.fn(async () => responseFor({ product_id: id(9), id: id(21) }));
    const detail = vi.fn(async () => responseFor());
    const page = vi.fn(async () => ({ items: [], nextCursor: null }));

    await first.getOrLoad(target, detail);
    await first.getOrLoad(live, liveLoader);
    await first.getOrLoad(otherProduct, otherProductLoader);
    await first.getOrLoadList(scope, page);
    await first.getOrLoadList({ ...scope, active: false }, page);
    await second.invalidate(scope);
    await first.getOrLoad(target, detail);
    await first.getOrLoadList(scope, page);
    await first.getOrLoadList({ ...scope, active: false }, page);
    await first.getOrLoad(live, liveLoader);
    await first.getOrLoad(otherProduct, otherProductLoader);

    expect(detail).toHaveBeenCalledTimes(2);
    expect(page).toHaveBeenCalledTimes(4);
    expect(liveLoader).toHaveBeenCalledTimes(1);
    expect(otherProductLoader).toHaveBeenCalledTimes(1);
  });

  it.each(["detail", "list"] as const)(
    "cannot refill the current %s entry from a pre-write load",
    async (kind) => {
      const store = new MemoryCacheStore();
      const first = createPricesCache(testCache(store));
      const second = createPricesCache(testCache(store));
      const started = deferred<void>();
      const release = deferred<void>();
      const stale = responseFor({ metadata: { revision: "before" } });
      const fresh = responseFor({ metadata: { revision: "after" } });
      const read = (cache: PricesCache, loader: () => Promise<PriceResponse>) =>
        kind === "detail"
          ? cache.getOrLoad(target, loader)
          : cache.getOrLoadList(scope, async () => ({
              items: [(await loader()).price],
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
    { price: {} },
    { price: { ...responseFor().price, unitAmountMinor: 9007199254740992 } },
    { price: { ...responseFor().price, pricingType: "one_time" } },
    responseFor({ merchant_id: id(4) }),
    responseFor({ product_id: id(9) }),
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
    const cache = createPricesCache(testCache(store));
    const loader = vi.fn(async () => responseFor());
    await expect(cache.getOrLoad(target, loader)).resolves.toEqual(responseFor());
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it.each([
    { items: [responseFor({ merchant_id: id(4) }).price], nextCursor: null },
    { items: [responseFor({ product_id: id(9) }).price], nextCursor: null },
    { items: [responseFor({ active: false }).price], nextCursor: null },
    { items: [responseFor({ mode: "live" }).price], nextCursor: null },
    { items: [responseFor({ plan_id: id(31) }).price], nextCursor: null },
    { items: [responseFor({ plan_id: null }).price], nextCursor: null },
    {
      items: [
        responseFor({ pricing_type: "one_time", billing_interval: null, interval_count: null })
          .price,
      ],
      nextCursor: null,
    },
    { items: [responseFor().price, responseFor({ id: id(21) }).price], nextCursor: null },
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
    const cache = createPricesCache(testCache(store));
    const loader = vi.fn(async () => ({ items: [responseFor().price], nextCursor: null }));
    await expect(
      cache.getOrLoadList(
        {
          ...scope,
          limit: 1,
          active: true,
          plan_id: id(30),
          pricing_type: "recurring",
        },
        loader,
      ),
    ).resolves.toEqual({
      items: [responseFor().price],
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
    const first = createPricesCache(testCache(store));
    const second = createPricesCache(testCache(store));
    let current = responseFor({ metadata: { revision: "before" } });
    const pending = first.getOrLoad(target, async () => current);
    try {
      await started.promise;
      current = responseFor({ metadata: { revision: "after" } });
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
    const cache = createPricesCache(testCache(new MemoryCacheStore({ clock: { now: () => now } })));
    const loader = vi.fn(async () => responseFor());
    await cache.getOrLoad(target, loader);
    now = 30_000;
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not reuse data when its scope version expires or is evicted", async () => {
    const store = new MemoryCacheStore();
    const cache = createPricesCache(testCache(store));
    const loader = vi.fn(async () => responseFor());
    await cache.getOrLoad(target, loader);
    await store.delete([
      [
        "api-data-v1",
        "prices",
        "v1",
        scope.merchant_id,
        scope.mode,
        scope.product_id,
        "version",
      ].join(":"),
    ]);
    await cache.getOrLoad(target, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent detail loads and propagates uncached loader failures", async () => {
    const cache = createPricesCache(testCache());
    const failure = new Error("synthetic missing price");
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
    const cache = createPricesCache(testCache(store));
    await expect(cache.getOrLoad(target, async () => responseFor())).resolves.toEqual(
      responseFor(),
    );
    await expect(
      cache.getOrLoadList(scope, async () => ({ items: [], nextCursor: null })),
    ).resolves.toEqual({ items: [], nextCursor: null });
    await expect(cache.invalidate(scope)).resolves.toBeUndefined();
  });
});
