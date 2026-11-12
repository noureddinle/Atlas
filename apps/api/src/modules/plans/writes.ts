import type {
  ChangePlanStatusBody,
  CreatePlanBody,
  PlanResponse,
  UpdatePlanBody,
} from "@software/contract";
import {
  ChangePlanStatusBodySchema,
  CreatePlanBodySchema,
  PlanResponseSchema,
  plansContract,
  UpdatePlanBodySchema,
} from "@software/contract";
import type { DatabaseClient, PlanScope, PlanTarget } from "@software/db";
import { changePlanStatus, createPlan, PlanError, updatePlan } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../../middleware/index.js";
import type { PlansCache } from "./cache.js";
import { toPlanDto } from "./mappers.js";
import { parsePlanId, parseProductId } from "./validation.js";

export interface PlansWriteServiceOptions {
  db: DatabaseClient;
  cache?: PlansCache;
}

function throwPlanError(error: unknown): never {
  if (error instanceof PlanError) {
    switch (error.code) {
      case "merchant_not_found":
      case "product_not_found":
        throw new AppError("not_found", "Product not found.");

      case "plan_not_found":
        throw new AppError("not_found", "Plan not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot configure plans in this mode.");

      case "product_inactive":
        throw new AppError(
          "conflict",
          "Cannot create or reactivate a plan for an inactive product.",
        );
    }
  }

  throw error;
}

export function createPlansWriteService({ db, cache }: PlansWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    productId: string,
    body: CreatePlanBody,
    key: string,
  ): Promise<PlanResponse> {
    const access = requireMerchantActor(context);
    const scope: PlanScope = {
      ...access.scope,
      product_id: parseProductId(productId),
    };
    const parsed = CreatePlanBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid plan details.");
    }

    const input = parsed.data;
    const route = plansContract.create;

    try {
      const response = await executeIdempotently<PlanResponse>({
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
        responseSchema: PlanResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const plan = await createPlan(trx, {
            ...scope,
            actor: access.actor,
            name: input.name,
            description: input.description ?? null,
            metadata: input.metadata ?? {},
          });

          return { plan: toPlanDto(plan) };
        },
      });
      await cache?.invalidate(scope);
      return response;
    } catch (error) {
      throwPlanError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    productId: string,
    planId: string,
    body: UpdatePlanBody,
    key: string,
  ): Promise<PlanResponse> {
    const access = requireMerchantActor(context);
    const target: PlanTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
      plan_id: parsePlanId(planId),
    };
    const parsed = UpdatePlanBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid plan update.");
    }

    const input = parsed.data;
    const route = plansContract.update;

    try {
      const response = await executeIdempotently<PlanResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id)
          .replace(":planId", target.plan_id),
        body: input,
        responseCode: 200,
        responseSchema: PlanResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const plan = await updatePlan(trx, {
            ...target,
            actor: access.actor,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
          });

          return { plan: toPlanDto(plan) };
        },
      });
      await cache?.invalidate(target);
      return response;
    } catch (error) {
      throwPlanError(error);
    }
  }

  async function changeStatus(
    context: AuthContext | null,
    productId: string,
    planId: string,
    body: ChangePlanStatusBody,
    key: string,
  ): Promise<PlanResponse> {
    const access = requireMerchantActor(context);
    const target: PlanTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
      plan_id: parsePlanId(planId),
    };
    const parsed = ChangePlanStatusBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid plan status.");
    }

    const input = parsed.data;
    const route = plansContract.changeStatus;

    try {
      const response = await executeIdempotently<PlanResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id)
          .replace(":planId", target.plan_id),
        body: input,
        responseCode: 200,
        responseSchema: PlanResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const plan = await changePlanStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { plan: toPlanDto(plan) };
        },
      });
      await cache?.invalidate(target);
      return response;
    } catch (error) {
      throwPlanError(error);
    }
  }

  return { create, update, changeStatus };
}

export type PlansWriteService = ReturnType<typeof createPlansWriteService>;
