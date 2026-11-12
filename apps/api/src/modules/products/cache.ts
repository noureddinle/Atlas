import { createHash, randomUUID } from "node:crypto";
import {
  ListProductsQuerySchema,
  MerchantModeParamsSchema,
  type ProductListResponse,
  ProductListResponseSchema,
  ProductParamsSchema,
  type ProductResponse,
  ProductResponseSchema,
  UuidSchema,
} from "@software/contract";
import type { ListProductsInput, ProductScope, ProductTarget } from "@software/db";
import type { Cache } from "@software/infra";

const TTL_MS = 30_000;
const VERSION_TTL_MS = 5 * 60_000;

function normalizeScope(input: ProductScope): ProductScope {
  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
  });
  if (!parsed.success) throw new RangeError("Invalid product cache scope");
  return { merchant_id: parsed.data.merchantId.toLowerCase(), mode: parsed.data.mode };
}

function normalizeTarget(input: ProductTarget): ProductTarget {
  const parsed = ProductParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    productId: input.product_id,
  });
  if (!parsed.success) throw new RangeError("Invalid product cache target");
  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    product_id: parsed.data.productId.toLowerCase(),
  };
}

function normalizeList(input: ListProductsInput) {
  const scope = normalizeScope(input);
  const parsed = ListProductsQuerySchema.safeParse({
    limit: String(input.limit ?? 50),
    ...(input.active === undefined ? {} : { active: String(input.active) }),
    ...(input.after_product_id === undefined ? {} : { cursor: input.after_product_id }),
  });
  if (!parsed.success) throw new RangeError("Invalid product cache filters");
  return {
    ...scope,
    limit: Number(parsed.data.limit),
    active: parsed.data.active === undefined ? undefined : parsed.data.active === "true",
    cursor: parsed.data.cursor?.toLowerCase(),
  };
}

function scopeKey(scope: ProductScope): string {
  return ["products", "v2", scope.merchant_id, scope.mode].join(":");
}

function parseResponse(value: unknown, target: ProductTarget): ProductResponse | undefined {
  const parsed = ProductResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { product } = parsed.data;
  if (
    product.id.toLowerCase() !== target.product_id ||
    product.merchantId.toLowerCase() !== target.merchant_id ||
    product.mode !== target.mode
  ) {
    return undefined;
  }
  return parsed.data;
}

function parseListResponse(
  value: unknown,
  input: ReturnType<typeof normalizeList>,
): ProductListResponse | undefined {
  const parsed = ProductListResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { items, nextCursor } = parsed.data;
  if (
    items.length > input.limit ||
    items.some(
      (product) =>
        product.merchantId.toLowerCase() !== input.merchant_id ||
        product.mode !== input.mode ||
        (input.active !== undefined && product.active !== input.active),
    ) ||
    (nextCursor !== null &&
      (items.length !== input.limit || items.at(-1)?.id.toLowerCase() !== nextCursor.toLowerCase()))
  ) {
    return undefined;
  }
  return parsed.data;
}

export function createProductsCache(cache: Cache) {
  async function versionFor(scope: ProductScope): Promise<string> {
    const key = `${scopeKey(scope)}:version`;
    const value = await cache.getOrLoad<unknown>(key, async () => randomUUID(), {
      ttlMs: VERSION_TTL_MS,
    });
    const parsed = UuidSchema.safeParse(value);
    if (parsed.success) return parsed.data.toLowerCase();
    const version = randomUUID();
    await cache.set(key, version, VERSION_TTL_MS);
    return version;
  }

  async function loadCached<T>(
    key: string,
    parse: (value: unknown) => T | undefined,
    loader: () => Promise<T>,
  ): Promise<T> {
    async function load(): Promise<T> {
      const response = parse(await loader());
      if (response === undefined) {
        throw new Error("Product loader returned an invalid response or scope");
      }
      return response;
    }

    const value = await cache.getOrLoad<unknown>(key, load, { ttlMs: TTL_MS });
    const response = parse(value);
    if (response !== undefined) return response;
    await cache.delete(key);
    const fresh = await load();
    await cache.set(key, fresh, TTL_MS);
    return fresh;
  }

  async function getOrLoad(
    input: ProductTarget,
    loader: () => Promise<ProductResponse>,
  ): Promise<ProductResponse> {
    const target = normalizeTarget(input);
    const version = await versionFor(target);
    const key = [scopeKey(target), version, "get", target.product_id].join(":");
    return loadCached(key, (value) => parseResponse(value, target), loader);
  }

  async function getOrLoadList(
    input: ListProductsInput,
    loader: () => Promise<ProductListResponse>,
  ): Promise<ProductListResponse> {
    const target = normalizeList(input);
    const version = await versionFor(target);
    const filters = createHash("sha256")
      .update(JSON.stringify([target.limit, target.active ?? null, target.cursor ?? null]))
      .digest("hex");
    const key = [scopeKey(target), version, "list", filters].join(":");
    return loadCached(key, (value) => parseListResponse(value, target), loader);
  }

  async function invalidate(input: ProductScope): Promise<void> {
    const scope = normalizeScope(input);
    // A new scope version invalidates every page/filter and detail entry. An
    // older in-flight load can only fill its old version, which readers stop using.
    await cache.set(`${scopeKey(scope)}:version`, randomUUID(), VERSION_TTL_MS);
  }

  return { getOrLoad, getOrLoadList, invalidate };
}

export type ProductsCache = ReturnType<typeof createProductsCache>;
