import { createHash, randomUUID } from "node:crypto";
import {
  ListTaxRatesQuerySchema,
  MerchantModeParamsSchema,
  TaxRateListResponseSchema,
  TaxRateParamsSchema,
  TaxRateResponseSchema,
  UuidSchema,
} from "@atlas/contract";
import type {
  TaxRateListResponse,
  TaxRateResponse,
} from "@atlas/contract";
import type {
  ListTaxRatesInput,
  TaxRateScope,
  TaxRateTarget,
} from "@atlas/db";
import type { Cache } from "@atlas/infra";

const TTL_MS = 30_000;
const VERSION_TTL_MS = 5 * 60_000;

function normalizeScope(input: TaxRateScope): TaxRateScope {
  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
  });

  if (!parsed.success) {
    throw new RangeError("Invalid tax rate cache scope");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}

function normalizeTarget(input: TaxRateTarget): TaxRateTarget {
  const parsed = TaxRateParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    taxRateId: input.tax_rate_id,
  });

  if (!parsed.success) {
    throw new RangeError("Invalid tax rate cache target");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    tax_rate_id: parsed.data.taxRateId.toLowerCase(),
  };
}

function normalizeList(input: ListTaxRatesInput) {
  const scope = normalizeScope(input);
  const parsed = ListTaxRatesQuerySchema.safeParse({
    limit: String(input.limit ?? 50),
    ...(input.active === undefined
      ? {}
      : { active: String(input.active) }),
    ...(input.after_tax_rate_id === undefined
      ? {}
      : { cursor: input.after_tax_rate_id }),
  });

  if (!parsed.success) {
    throw new RangeError("Invalid tax rate cache filters");
  }

  return {
    ...scope,
    limit: Number(parsed.data.limit),
    active:
      parsed.data.active === undefined
        ? undefined
        : parsed.data.active === "true",
    cursor: parsed.data.cursor?.toLowerCase(),
  };
}

function scopeKey(scope: TaxRateScope): string {
  return ["tax-rates", "v1", scope.merchant_id, scope.mode].join(":");
}

function parseResponse(
  value: unknown,
  target: TaxRateTarget,
): TaxRateResponse | undefined {
  const parsed = TaxRateResponseSchema.safeParse(value);

  if (!parsed.success) return undefined;

  const { taxRate } = parsed.data;

  if (
    taxRate.id.toLowerCase() !== target.tax_rate_id ||
    taxRate.merchantId.toLowerCase() !== target.merchant_id ||
    taxRate.mode !== target.mode
  ) {
    return undefined;
  }

  return parsed.data;
}

function parseListResponse(
  value: unknown,
  input: ReturnType<typeof normalizeList>,
): TaxRateListResponse | undefined {
  const parsed = TaxRateListResponseSchema.safeParse(value);

  if (!parsed.success) return undefined;

  const { items, nextCursor } = parsed.data;

  if (
    items.length > input.limit ||
    items.some(
      (rate) =>
        rate.merchantId.toLowerCase() !== input.merchant_id ||
        rate.mode !== input.mode ||
        (input.active !== undefined && rate.active !== input.active),
    ) ||
    (nextCursor !== null &&
      (items.length !== input.limit ||
        items.at(-1)?.id.toLowerCase() !== nextCursor.toLowerCase()))
  ) {
    return undefined;
  }

  return parsed.data;
}

export function createTaxRatesCache(cache: Cache) {
  async function versionFor(scope: TaxRateScope): Promise<string> {
    const key = `${scopeKey(scope)}:version`;
    const value = await cache.getOrLoad<unknown>(
      key,
      async () => randomUUID(),
      { ttlMs: VERSION_TTL_MS },
    );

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
        throw new Error(
          "Tax rate loader returned an invalid response or scope",
        );
      }

      return response;
    }

    const value = await cache.getOrLoad<unknown>(key, load, {
      ttlMs: TTL_MS,
    });
    const response = parse(value);

    if (response !== undefined) return response;

    await cache.delete(key);
    const fresh = await load();
    await cache.set(key, fresh, TTL_MS);
    return fresh;
  }

  async function getOrLoad(
    input: TaxRateTarget,
    loader: () => Promise<TaxRateResponse>,
  ): Promise<TaxRateResponse> {
    const target = normalizeTarget(input);
    const version = await versionFor(target);
    const key = [
      scopeKey(target),
      version,
      "get",
      target.tax_rate_id,
    ].join(":");

    return loadCached(
      key,
      (value) => parseResponse(value, target),
      loader,
    );
  }

  async function getOrLoadList(
    input: ListTaxRatesInput,
    loader: () => Promise<TaxRateListResponse>,
  ): Promise<TaxRateListResponse> {
    const target = normalizeList(input);
    const version = await versionFor(target);
    const filters = createHash("sha256")
      .update(
        JSON.stringify([
          target.limit,
          target.active ?? null,
          target.cursor ?? null,
        ]),
      )
      .digest("hex");

    const key = [scopeKey(target), version, "list", filters].join(":");

    return loadCached(
      key,
      (value) => parseListResponse(value, target),
      loader,
    );
  }

  async function invalidate(input: TaxRateScope): Promise<void> {
    const scope = normalizeScope(input);

    await cache.set(
      `${scopeKey(scope)}:version`,
      randomUUID(),
      VERSION_TTL_MS,
    );
  }

  return { getOrLoad, getOrLoadList, invalidate };
}

export type TaxRatesCache = ReturnType<typeof createTaxRatesCache>;