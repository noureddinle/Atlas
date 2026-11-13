import type { ListPricesQuery, PriceListResponse, PriceResponse } from "@software/contract";
import { ListPricesQuerySchema, pricesContract } from "@software/contract";
import type { DatabaseClient, ListPricesInput, PriceScope } from "@software/db";
import { findPlanById, findPriceById, findProductById, listPrices } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../../middleware/index.js";
import type { PricesCache } from "./cache.js";
import { toPriceDto } from "./mappers.js";
import { parsePlanId, parsePriceId, parseProductId } from "./validation.js";

export interface PricesReadServiceOptions {
  db: DatabaseClient;
  cache?: PricesCache;
}

export function createPricesReadService({ db, cache }: PricesReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    productId: string,
    operation: "list" | "get",
  ): Promise<PriceScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, pricesContract[operation].config.access);

    const scope: PriceScope = {
      ...access.scope,
      product_id: parseProductId(productId),
    };

    if (!(await findProductById(db, scope))) {
      throw new AppError("not_found", "Product not found.");
    }

    return scope;
  }

  async function list(
    context: AuthContext | null,
    productId: string,
    query: ListPricesQuery,
  ): Promise<PriceListResponse> {
    const scope = await authorizeRead(context, productId, "list");
    const parsed = ListPricesQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid price filters.");
    }

    const input = parsed.data;

    const cursor = input.cursor === undefined ? undefined : parsePriceId(input.cursor);

    const planId = input.planId === undefined ? undefined : parsePlanId(input.planId);

    if (planId !== undefined && !(await findPlanById(db, { ...scope, plan_id: planId }))) {
      throw new AppError("validation_error", "Invalid price plan filter.");
    }

    if (cursor !== undefined && !(await findPriceById(db, { ...scope, price_id: cursor }))) {
      throw new AppError("validation_error", "Invalid price cursor.");
    }

    const listInput: ListPricesInput = {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(input.active === undefined ? {} : { active: input.active === "true" }),
      ...(planId === undefined ? {} : { plan_id: planId }),
      ...(input.pricingType === undefined ? {} : { pricing_type: input.pricingType }),
      ...(cursor === undefined ? {} : { after_price_id: cursor }),
    };

    async function load(): Promise<PriceListResponse> {
      const page = await listPrices(db, listInput);
      return { items: page.items.map(toPriceDto), nextCursor: page.next_cursor };
    }

    return cache ? cache.getOrLoadList(listInput, load) : load();
  }

  async function get(
    context: AuthContext | null,
    productId: string,
    priceId: string,
  ): Promise<PriceResponse> {
    const scope = await authorizeRead(context, productId, "get");

    const target = {
      ...scope,
      price_id: parsePriceId(priceId),
    };

    async function load(): Promise<PriceResponse> {
      const price = await findPriceById(db, target);
      if (!price) throw new AppError("not_found", "Price not found.");
      return { price: toPriceDto(price) };
    }

    return cache ? cache.getOrLoad(target, load) : load();
  }

  return { list, get };
}

export type PricesReadService = ReturnType<typeof createPricesReadService>;
