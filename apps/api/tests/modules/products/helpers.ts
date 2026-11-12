import type { Product } from "@software/db";
import { Cache, type CacheStore, MemoryCacheStore } from "@software/infra";
import { toProductDto } from "../../../src/modules/products/mappers.js";

export const id = (value: number) =>
  `aaaaaaaa-aaaa-4aaa-8aaa-${value.toString().padStart(12, "0")}`;
export const at = new Date("2026-11-01T10:00:00.000Z");
export const scope = { merchant_id: id(1), mode: "test" as const };
export const target = { ...scope, product_id: id(2) };
export const product: Product = {
  id: target.product_id,
  ...scope,
  name: "Monthly service",
  description: null,
  image_url: null,
  active: true,
  metadata: {},
  created_at: at,
  updated_at: at,
};

export function responseFor(changes: Partial<Product> = {}) {
  return { product: toProductDto({ ...product, ...changes }) };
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
