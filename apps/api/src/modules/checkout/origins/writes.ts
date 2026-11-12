import type {
  CheckoutOriginResponse,
  CreateCheckoutOriginBody,
  UpdateCheckoutOriginBody,
} from "@software/contract";
import {
  CheckoutOriginResponseSchema,
  CreateCheckoutOriginBodySchema,
  checkoutOriginsContract,
  UpdateCheckoutOriginBodySchema,
} from "@software/contract";
import type { CheckoutOriginTarget, DatabaseClient } from "@software/db";
import {
  CheckoutOriginError,
  changeCheckoutOriginStatus,
  createCheckoutOrigin,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../../middleware/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../../../middleware/index.js";
import { toCheckoutOriginDto } from "./mappers.js";
import { parseCheckoutOriginId } from "./validation.js";

export interface CheckoutOriginsWriteServiceOptions {
  db: DatabaseClient;
}

function throwCheckoutOriginError(error: unknown): never {
  if (error instanceof CheckoutOriginError) {
    switch (error.code) {
      case "merchant_not_found":
      case "origin_not_found":
        throw new AppError("not_found", "Checkout origin not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot activate checkout origins in this mode.");

      case "origin_conflict":
        throw new AppError("conflict", "Checkout origin already exists in this merchant and mode.");
    }
  }

  throw error;
}

export function createCheckoutOriginsWriteService({ db }: CheckoutOriginsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateCheckoutOriginBody,
    key: string,
  ): Promise<CheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin.");
    }

    const url = new URL(parsed.data.origin);

    if (access.scope.mode === "live" && url.protocol !== "https:") {
      throw new AppError("validation_error", "Live checkout origins must use HTTPS.");
    }

    const input = { origin: url.origin };
    const route = checkoutOriginsContract.create;

    try {
      return await executeIdempotently<CheckoutOriginResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: CheckoutOriginResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await createCheckoutOrigin(trx, {
            ...access.scope,
            actor: access.actor,
            origin: input.origin,
          });

          return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    checkoutOriginId: string,
    body: UpdateCheckoutOriginBody,
    key: string,
  ): Promise<CheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const target: CheckoutOriginTarget = {
      ...access.scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    };

    const parsed = UpdateCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin update.");
    }

    const input = parsed.data;
    const route = checkoutOriginsContract.update;

    try {
      return await executeIdempotently<CheckoutOriginResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":checkoutOriginId", target.checkout_origin_id),
        body: input,
        responseCode: 200,
        responseSchema: CheckoutOriginResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await changeCheckoutOriginStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  return { create, update };
}

export type CheckoutOriginsWriteService = ReturnType<typeof createCheckoutOriginsWriteService>;
