import type { Price } from "@software/db";
import { Cache, type CacheStore, MemoryCacheStore } from "@software/infra";
import { toPriceDto } from "../../../src/modules/prices/mappers.js";

export const id = (value: number) =>
  `aaaaaaaa-aaaa-4aaa-8aaa-${value.toString().padStart(12, "0")}`;
export const at = new Date("2026-11-01T10:00:00.000Z");
export const scope = { merchant_id: id(1), mode: "test" as const, product_id: id(2) };
export const target = { ...scope, price_id: id(20) };
export const price: Price = {
  id: target.price_id,
  ...scope,
  plan_id: id(30),
  currency: "MAD",
  unit_amount_minor: 9007199254740993n,
  pricing_type: "recurring",
  billing_interval: "month",
  interval_count: 1,
  active: true,
  metadata: {},
  created_at: at,
  updated_at: at,
};

export function responseFor(changes: Partial<Price> = {}) {
  return { price: toPriceDto({ ...price, ...changes }) };
}

export function testCache(store: CacheStore = new MemoryCacheStore()) {
  return new Cache({ store, namespace: "api-data-v1", defaultTtlMs: 30_000, ttlJitter: 0 });
}

export function deferred<T>() {
  let resolve = (_value: T): void => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
