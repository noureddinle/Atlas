import {
  CreateMerchantCheckoutOriginBodySchema,
  merchantCheckoutOriginsContract,
  MerchantCheckoutOriginResponseSchema,
  UpdateMerchantCheckoutOriginBodySchema,
} from "@software/contract";
import type {
  CreateMerchantCheckoutOriginBody,
  MerchantCheckoutOriginResponse,
  UpdateMerchantCheckoutOriginBody,
} from "@software/contract";
import {
  changeMerchantCheckoutOriginStatus,
  createMerchantCheckoutOrigin,
  MerchantCheckoutOriginError,
} from "@software/db";
import type {
  DatabaseClient,
  MerchantCheckoutOriginTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import {
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../middleware/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { toMerchantCheckoutOriginDto } from "./mappers.js";
import { parseCheckoutOriginId } from "./validation.js";

export interface MerchantCheckoutOriginsWriteServiceOptions {
  db: DatabaseClient;
}

function throwCheckoutOriginError(error: unknown): never {
  if (error instanceof MerchantCheckoutOriginError) {
    switch (error.code) {
      case "merchant_not_found":
      case "origin_not_found":
        throw new AppError("not_found", "Checkout origin not found.");

      case "merchant_not_eligible":
        throw new AppError(
          "forbidden",
          "Merchant cannot activate checkout origins in this mode.",
        );

      case "origin_conflict":
        throw new AppError(
          "conflict",
          "Checkout origin already exists in this merchant and mode.",
        );
    }
  }

  throw error;
}

export function createMerchantCheckoutOriginsWriteService({
  db,
}: MerchantCheckoutOriginsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateMerchantCheckoutOriginBody,
    key: string,
  ): Promise<MerchantCheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateMerchantCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin.");
    }

    const url = new URL(parsed.data.origin);

    if (access.scope.mode === "live" && url.protocol !== "https:") {
      throw new AppError("validation_error", "Live checkout origins must use HTTPS.");
    }

    const input = { origin: url.origin };
    const route = merchantCheckoutOriginsContract.create;

    try {
      return await executeIdempotently<MerchantCheckoutOriginResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: MerchantCheckoutOriginResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await createMerchantCheckoutOrigin(trx, {
            ...access.scope,
            actor: access.actor,
            origin: input.origin,
          });

          return { checkoutOrigin: toMerchantCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    checkoutOriginId: string,
    body: UpdateMerchantCheckoutOriginBody,
    key: string,
  ): Promise<MerchantCheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const target: MerchantCheckoutOriginTarget = {
      ...access.scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    };

    const parsed = UpdateMerchantCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin update.");
    }

    const input = parsed.data;
    const route = merchantCheckoutOriginsContract.update;

    try {
      return await executeIdempotently<MerchantCheckoutOriginResponse>({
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
        responseSchema: MerchantCheckoutOriginResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await changeMerchantCheckoutOriginStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { checkoutOrigin: toMerchantCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  return { create, update };
}

export type MerchantCheckoutOriginsWriteService = ReturnType<
  typeof createMerchantCheckoutOriginsWriteService
>;