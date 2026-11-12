import { createHash, randomUUID } from "node:crypto";
import {
  ListPlansQuerySchema,
  type PlanListResponse,
  PlanListResponseSchema,
  PlanParamsSchema,
  type PlanResponse,
  PlanResponseSchema,
  ProductParamsSchema,
  UuidSchema,
} from "@software/contract";
import type { ListPlansInput, PlanScope, PlanTarget } from "@software/db";
import type { Cache } from "@software/infra";

const TTL_MS = 30_000;
const VERSION_TTL_MS = 5 * 60_000;

function normalizeScope(input: PlanScope): PlanScope {
  const parsed = ProductParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    productId: input.product_id,
  });
  if (!parsed.success) throw new RangeError("Invalid plan cache scope");
  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    product_id: parsed.data.productId.toLowerCase(),
  };
}

function normalizeTarget(input: PlanTarget): PlanTarget {
  const parsed = PlanParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    productId: input.product_id,
    planId: input.plan_id,
  });
  if (!parsed.success) throw new RangeError("Invalid plan cache target");
  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    product_id: parsed.data.productId.toLowerCase(),
    plan_id: parsed.data.planId.toLowerCase(),
  };
}

function normalizeList(input: ListPlansInput) {
  const scope = normalizeScope(input);
  const parsed = ListPlansQuerySchema.safeParse({
    limit: String(input.limit ?? 50),
    ...(input.active === undefined ? {} : { active: String(input.active) }),
    ...(input.after_plan_id === undefined ? {} : { cursor: input.after_plan_id }),
  });
  if (!parsed.success) throw new RangeError("Invalid plan cache filters");
  return {
    ...scope,
    limit: Number(parsed.data.limit),
    active: parsed.data.active === undefined ? undefined : parsed.data.active === "true",
    cursor: parsed.data.cursor?.toLowerCase(),
  };
}

function scopeKey(scope: PlanScope): string {
  return ["plans", "v1", scope.merchant_id, scope.mode, scope.product_id].join(":");
}

function parseResponse(value: unknown, target: PlanTarget): PlanResponse | undefined {
  const parsed = PlanResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { plan } = parsed.data;
  if (
    plan.id.toLowerCase() !== target.plan_id ||
    plan.productId.toLowerCase() !== target.product_id ||
    plan.merchantId.toLowerCase() !== target.merchant_id ||
    plan.mode !== target.mode
  ) {
    return undefined;
  }
  return parsed.data;
}

function parseListResponse(
  value: unknown,
  input: ReturnType<typeof normalizeList>,
): PlanListResponse | undefined {
  const parsed = PlanListResponseSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { items, nextCursor } = parsed.data;
  if (
    items.length > input.limit ||
    items.some(
      (plan) =>
        plan.merchantId.toLowerCase() !== input.merchant_id ||
        plan.mode !== input.mode ||
        plan.productId.toLowerCase() !== input.product_id ||
        (input.active !== undefined && plan.active !== input.active),
    ) ||
    (nextCursor !== null &&
      (items.length !== input.limit || items.at(-1)?.id.toLowerCase() !== nextCursor.toLowerCase()))
  ) {
    return undefined;
  }
  return parsed.data;
}

export function createPlansCache(cache: Cache) {
  async function versionFor(scope: PlanScope): Promise<string> {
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
        throw new Error("Plan loader returned an invalid response or scope");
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
    input: PlanTarget,
    loader: () => Promise<PlanResponse>,
  ): Promise<PlanResponse> {
    const target = normalizeTarget(input);
    const version = await versionFor(target);
    const key = [scopeKey(target), version, "get", target.plan_id].join(":");
    return loadCached(key, (value) => parseResponse(value, target), loader);
  }

  async function getOrLoadList(
    input: ListPlansInput,
    loader: () => Promise<PlanListResponse>,
  ): Promise<PlanListResponse> {
    const target = normalizeList(input);
    const version = await versionFor(target);
    const filters = createHash("sha256")
      .update(JSON.stringify([target.limit, target.active ?? null, target.cursor ?? null]))
      .digest("hex");
    const key = [scopeKey(target), version, "list", filters].join(":");
    return loadCached(key, (value) => parseListResponse(value, target), loader);
  }

  async function invalidate(input: PlanScope): Promise<void> {
    const scope = normalizeScope(input);
    // A new scope version invalidates every page/filter and detail entry. An
    // older in-flight load can only fill its old version, which readers stop using.
    await cache.set(`${scopeKey(scope)}:version`, randomUUID(), VERSION_TTL_MS);
  }

  return { getOrLoad, getOrLoadList, invalidate };
}

export type PlansCache = ReturnType<typeof createPlansCache>;
