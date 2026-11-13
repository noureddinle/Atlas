import { createHash, randomUUID } from "node:crypto";
import {
  ListPricesQuerySchema,
  type PriceListResponse,
  PriceListResponseSchema,
  PriceParamsSchema,
  type PriceResponse,
  PriceResponseSchema,
  ProductParamsSchema,
  UuidSchema,
} from "@software/contract";
import type { ListPricesInput, PriceScope, PriceTarget } from "@software/db";
import type { Cache } from "@software/infra";

const TTL_MS = 30_000;
const VERSION_TTL_MS = 5 * 60_000;

function normalizeScope(input: PriceScope): PriceScope {
  const parsed = ProductParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    productId: input.product_id,
  });
  if (!parsed.success) throw new RangeError("Invalid price cache scope");
  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    product_id: parsed.data.productId.toLowerCase(),
  };
}

function normalizeTarget(input: PriceTarget): PriceTarget {
  const parsed = PriceParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    productId: input.product_id,
    priceId: input.price_id,
  });
  if (!parsed.success) throw new RangeError("Invalid price cache target");
  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    product_id: parsed.data.productId.toLowerCase(),
    price_id: parsed.data.priceId.toLowerCase(),
  };
}

function normalizeList(input: ListPricesInput) {
  const scope = normalizeScope(input);
  const parsed = ListPricesQuerySchema.safeParse({
    limit: String(input.limit ?? 50),
    ...(input.active === undefined ? {} : { active: String(input.active) }),
    ...(input.after_price_id === undefined ? {} : { cursor: input.after_price_id }),
    ...(input.plan_id === undefined ? {} : { planId: input.plan_id }),
    ...(input.pricing_type === undefined ? {} : { pricingType: input.pricing_type }),
  });
  if (!parsed.success) throw new RangeError("Invalid price cache filters");
  return {
    ...scope,
    limit: Number(parsed.data.limit),
    active: parsed.data.active === undefined ? undefined : parsed.data.active === "true",
    cursor: parsed.data.cursor?.toLowerCase(),
    planId: parsed.data.planId?.toLowerCase(),
    pricingType: parsed.data.pricingType,
  };
}

function scopeKey(scope: PriceScope): string {
  return ["prices", "v1", scope.merchant_id, scope.mode, scope.product_id].join(":");
}

function parseResponse(value: unknown, target: PriceTarget): PriceResponse | undefined {
  const parsed = PriceResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { price } = parsed.data;
  if (
    price.id.toLowerCase() !== target.price_id ||
    price.productId.toLowerCase() !== target.product_id ||
    price.merchantId.toLowerCase() !== target.merchant_id ||
    price.mode !== target.mode
  ) {
    return undefined;
  }
  return parsed.data;
}

function parseListResponse(
  value: unknown,
  input: ReturnType<typeof normalizeList>,
): PriceListResponse | undefined {
  const parsed = PriceListResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { items, nextCursor } = parsed.data;
  if (
    items.length > input.limit ||
    items.some(
      (price) =>
        price.merchantId.toLowerCase() !== input.merchant_id ||
        price.mode !== input.mode ||
        price.productId.toLowerCase() !== input.product_id ||
        (input.active !== undefined && price.active !== input.active) ||
        (input.planId !== undefined && price.planId?.toLowerCase() !== input.planId) ||
        (input.pricingType !== undefined && price.pricingType !== input.pricingType),
    ) ||
    (nextCursor !== null &&
      (items.length !== input.limit || items.at(-1)?.id.toLowerCase() !== nextCursor.toLowerCase()))
  ) {
    return undefined;
  }
  return parsed.data;
}

export function createPricesCache(cache: Cache) {
  async function versionFor(scope: PriceScope): Promise<string> {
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
        throw new Error("Price loader returned an invalid response or scope");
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
    input: PriceTarget,
    loader: () => Promise<PriceResponse>,
  ): Promise<PriceResponse> {
    const target = normalizeTarget(input);
    const version = await versionFor(target);
    const key = [scopeKey(target), version, "get", target.price_id].join(":");
    return loadCached(key, (value) => parseResponse(value, target), loader);
  }

  async function getOrLoadList(
    input: ListPricesInput,
    loader: () => Promise<PriceListResponse>,
  ): Promise<PriceListResponse> {
    const target = normalizeList(input);
    const version = await versionFor(target);
    const filters = createHash("sha256")
      .update(
        JSON.stringify([
          target.limit,
          target.active ?? null,
          target.cursor ?? null,
          target.planId ?? null,
          target.pricingType ?? null,
        ]),
      )
      .digest("hex");
    const key = [scopeKey(target), version, "list", filters].join(":");
    return loadCached(key, (value) => parseListResponse(value, target), loader);
  }

  async function invalidate(input: PriceScope): Promise<void> {
    const scope = normalizeScope(input);
    // Earlier in-flight loads can only fill their old version. Rotating the
    // scope invalidates every detail and page without scanning Redis.
    await cache.set(`${scopeKey(scope)}:version`, randomUUID(), VERSION_TTL_MS);
  }

  return { getOrLoad, getOrLoadList, invalidate };
}

export type PricesCache = ReturnType<typeof createPricesCache>;
