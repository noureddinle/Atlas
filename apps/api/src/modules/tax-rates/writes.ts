import type {
  CreateTaxRateBody,
  TaxRateResponse,
  UpdateTaxRateBody,
} from "@software/contract";
import {
  CreateTaxRateBodySchema,
  TaxRateResponseSchema,
  taxRatesContract,
  UpdateTaxRateBodySchema,
} from "@software/contract";
import type { DatabaseClient, TaxRateTarget } from "@software/db";
import { createTaxRate, updateTaxRate } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../middleware/index.js";
import { throwTaxRateError } from "./errors.js";
import { toTaxRateDto } from "./mappers.js";
import { parseTaxRateId } from "./validation.js";

export interface TaxRatesWriteServiceOptions {
  db: DatabaseClient;
}

export function createTaxRatesWriteService({
  db,
}: TaxRatesWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateTaxRateBody,
    key: string,
  ): Promise<TaxRateResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateTaxRateBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid tax rate details.",
      );
    }

    const input = parsed.data;
    const route = taxRatesContract.create;

    try {
      return await executeIdempotently<TaxRateResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: TaxRateResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const rate = await createTaxRate(trx, {
            ...access.scope,
            actor: access.actor,
            display_name: input.displayName,
            description: input.description ?? null,
            percentage: input.percentage,
            inclusive: input.inclusive,
            country: input.country ?? "MA",
          });

          return { taxRate: toTaxRateDto(rate) };
        },
      });
    } catch (error) {
      throwTaxRateError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    taxRateId: string,
    body: UpdateTaxRateBody,
    key: string,
  ): Promise<TaxRateResponse> {
    const access = requireMerchantActor(context);
    const target: TaxRateTarget = {
      ...access.scope,
      tax_rate_id: parseTaxRateId(taxRateId),
    };
    const parsed = UpdateTaxRateBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid tax rate update.",
      );
    }

    const input = parsed.data;
    const route = taxRatesContract.update;

    try {
      return await executeIdempotently<TaxRateResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":taxRateId", target.tax_rate_id),
        body: input,
        responseCode: 200,
        responseSchema: TaxRateResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const rate = await updateTaxRate(trx, {
            ...target,
            actor: access.actor,
            ...(input.displayName === undefined
              ? {}
              : { display_name: input.displayName }),
            ...(input.description === undefined
              ? {}
              : { description: input.description }),
            ...(input.active === undefined
              ? {}
              : { active: input.active }),
          });

          return { taxRate: toTaxRateDto(rate) };
        },
      });
    } catch (error) {
      throwTaxRateError(error);
    }
  }

  return { create, update };
}

export type TaxRatesWriteService = ReturnType<
  typeof createTaxRatesWriteService
>;