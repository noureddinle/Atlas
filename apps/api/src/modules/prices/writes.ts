import type {
  ChangePriceStatusBody,
  CreatePriceBody,
  PriceResponse,
  UpdatePriceBody,
} from "@software/contract";
import {
  ChangePriceStatusBodySchema,
  CreatePriceBodySchema,
  PriceResponseSchema,
  pricesContract,
  UpdatePriceBodySchema,
} from "@software/contract";
import type { CreatePriceInput, DatabaseClient, PriceScope, PriceTarget } from "@software/db";
import { changePriceStatus, createPrice, PriceError, updatePrice } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../../middleware/index.js";
import type { PricesCache } from "./cache.js";
import { toPriceDto } from "./mappers.js";
import { parsePlanId, parsePriceId, parseProductId } from "./validation.js";

export interface PricesWriteServiceOptions {
  db: DatabaseClient;
  cache?: PricesCache;
}

function throwPriceError(error: unknown): never {
  if (error instanceof PriceError) {
    switch (error.code) {
      case "merchant_not_found":
      case "product_not_found":
        throw new AppError("not_found", "Product not found.");

      case "plan_not_found":
        throw new AppError("not_found", "Plan not found.");

      case "price_not_found":
        throw new AppError("not_found", "Price not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot configure prices in this mode.");

      case "product_inactive":
        throw new AppError(
          "conflict",
          "Cannot create or reactivate a price for an inactive product.",
        );

      case "plan_inactive":
        throw new AppError("conflict", "Cannot create or reactivate a price for an inactive plan.");
    }
  }

  throw error;
}

export function createPricesWriteService({ db, cache }: PricesWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    productId: string,
    body: CreatePriceBody,
    key: string,
  ): Promise<PriceResponse> {
    const access = requireMerchantActor(context);

    const scope: PriceScope = {
      ...access.scope,
      product_id: parseProductId(productId),
    };

    const parsed = CreatePriceBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid price details.");
    }

    const input = parsed.data;
    const route = pricesContract.create;

    try {
      const response = await executeIdempotently<PriceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode)
          .replace(":productId", scope.product_id),
        body: input,
        responseCode: 201,
        responseSchema: PriceResponseSchema,

        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const common = {
            ...scope,
            actor: access.actor,
            currency: input.currency,
            unit_amount_minor: BigInt(input.unitAmountMinor),
            plan_id: input.planId == null ? null : parsePlanId(input.planId),
            metadata: input.metadata ?? {},
          };

          const values: CreatePriceInput =
            input.pricingType === "recurring"
              ? {
                  ...common,
                  pricing_type: "recurring",
                  billing_interval: input.billingInterval,
                  interval_count: input.intervalCount,
                }
              : {
                  ...common,
                  pricing_type: "one_time",
                };

          const price = await createPrice(trx, values);

          return { price: toPriceDto(price) };
        },
      });
      await cache?.invalidate(scope);
      return response;
    } catch (error) {
      throwPriceError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    productId: string,
    priceId: string,
    body: UpdatePriceBody,
    key: string,
  ): Promise<PriceResponse> {
    const access = requireMerchantActor(context);

    const target: PriceTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
      price_id: parsePriceId(priceId),
    };

    const parsed = UpdatePriceBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid price metadata.");
    }

    const input = parsed.data;
    const route = pricesContract.update;

    try {
      const response = await executeIdempotently<PriceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id)
          .replace(":priceId", target.price_id),
        body: input,
        responseCode: 200,
        responseSchema: PriceResponseSchema,

        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const price = await updatePrice(trx, {
            ...target,
            actor: access.actor,
            metadata: input.metadata,
          });

          return { price: toPriceDto(price) };
        },
      });
      await cache?.invalidate(target);
      return response;
    } catch (error) {
      throwPriceError(error);
    }
  }

  async function changeStatus(
    context: AuthContext | null,
    productId: string,
    priceId: string,
    body: ChangePriceStatusBody,
    key: string,
  ): Promise<PriceResponse> {
    const access = requireMerchantActor(context);

    const target: PriceTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
      price_id: parsePriceId(priceId),
    };

    const parsed = ChangePriceStatusBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid price status.");
    }

    const input = parsed.data;
    const route = pricesContract.changeStatus;

    try {
      const response = await executeIdempotently<PriceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id)
          .replace(":priceId", target.price_id),
        body: input,
        responseCode: 200,
        responseSchema: PriceResponseSchema,

        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const price = await changePriceStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { price: toPriceDto(price) };
        },
      });
      await cache?.invalidate(target);
      return response;
    } catch (error) {
      throwPriceError(error);
    }
  }

  return { create, update, changeStatus };
}

export type PricesWriteService = ReturnType<typeof createPricesWriteService>;
