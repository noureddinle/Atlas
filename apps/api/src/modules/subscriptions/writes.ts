import type {
  CreateSubscriptionBody,
  SetSubscriptionCancellationBody,
  SubscriptionResponse,
  UpdateSubscriptionBody,
} from "@software/contract";
import {
  BillingIntervalCountSchema,
  BillingIntervalSchema,
  BillingPositiveMinorAmountSchema,
  CreateSubscriptionBodySchema,
  SetSubscriptionCancellationBodySchema,
  SubscriptionResponseSchema,
  subscriptionsContract,
  UpdateSubscriptionBodySchema,
} from "@software/contract";
import type {
  DatabaseClient,
  SubscriptionTarget,
} from "@software/db";
import {
  cancelSubscription,
  createSubscription,
  findMerchantPriceById,
  setSubscriptionCancellation,
  SubscriptionError,
  updateSubscription,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../middleware/index.js";
import { toSubscriptionDto } from "./mappers.js";
import { calculateSubscriptionPeriod } from "./schedule.js";
import { parseSubscriptionId } from "./validation.js";

export interface SubscriptionsWriteServiceOptions {
  db: DatabaseClient;
}

function throwSubscriptionError(error: unknown): never {
  if (error instanceof SubscriptionError) {
    switch (error.code) {
      case "merchant_not_found":
        throw new AppError("not_found", "Merchant not found.");

      case "subscription_not_found":
        throw new AppError("not_found", "Subscription not found.");

      case "merchant_not_eligible":
        throw new AppError(
          "forbidden",
          "Merchant cannot create subscriptions in this mode.",
        );

      case "customer_not_eligible":
        throw new AppError(
          "conflict",
          "Customer is unavailable for this subscription.",
        );

      case "price_not_eligible":
        throw new AppError(
          "conflict",
          "Subscription requires an available recurring price in this currency.",
        );

      case "invalid_transition":
      case "period_conflict":
      case "cancellation_scheduled":
      case "canceled":
        throw new AppError("conflict", error.message);
    }
  }

  throw error;
}

export function createSubscriptionsWriteService({
  db,
}: SubscriptionsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateSubscriptionBody,
    key: string,
  ): Promise<SubscriptionResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateSubscriptionBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid subscription details.",
      );
    }

    const input = parsed.data;
    const route = subscriptionsContract.create;

    try {
      return await executeIdempotently<SubscriptionResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: SubscriptionResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const price = await findMerchantPriceById(trx, {
            ...access.scope,
            price_id: input.priceId.toLowerCase(),
          });

          if (
            !price ||
            !price.active ||
            price.pricing_type !== "recurring" ||
            price.currency !== input.currency
          ) {
            throw new SubscriptionError("price_not_eligible");
          }

          const interval = BillingIntervalSchema.safeParse(
            price.billing_interval,
          );
          const count = BillingIntervalCountSchema.safeParse(
            price.interval_count,
          );

          if (!interval.success || !count.success) {
            throw new SubscriptionError("price_not_eligible");
          }

          const quantity = input.quantity ?? 1;
          const amount = BillingPositiveMinorAmountSchema.safeParse(
            (price.unit_amount_minor * BigInt(quantity)).toString(),
          );

          if (!amount.success) {
            throw new AppError(
              "validation_error",
              "Subscription amount exceeds the supported billing range.",
            );
          }

          const billingAnchorAt =
            input.billingAnchorAt === undefined
              ? new Date()
              : new Date(input.billingAnchorAt);

          const period = calculateSubscriptionPeriod({
            billingAnchorAt,
            billingInterval: interval.data,
            intervalCount: count.data,
          });

          const subscription = await createSubscription(trx, {
            ...access.scope,
            actor: access.actor,
            customer_id: input.customerId.toLowerCase(),
            price_id: price.id,
            currency: input.currency,
            quantity,
            billing_anchor_at: billingAnchorAt,
            current_period_start: period.start,
            current_period_end: period.end,
            next_invoice_at: period.start,
            metadata: input.metadata ?? {},
          });

          return {
            subscription: toSubscriptionDto(subscription),
          };
        },
      });
    } catch (error) {
      throwSubscriptionError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    subscriptionId: string,
    body: UpdateSubscriptionBody,
    key: string,
  ): Promise<SubscriptionResponse> {
    const access = requireMerchantActor(context);
    const target: SubscriptionTarget = {
      ...access.scope,
      subscription_id: parseSubscriptionId(subscriptionId),
    };
    const parsed = UpdateSubscriptionBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid subscription update.",
      );
    }

    const input = parsed.data;
    const route = subscriptionsContract.update;

    try {
      return await executeIdempotently<SubscriptionResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":subscriptionId", target.subscription_id),
        body: input,
        responseCode: 200,
        responseSchema: SubscriptionResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const subscription = await updateSubscription(trx, {
            ...target,
            actor: access.actor,
            metadata: input.metadata,
          });

          return {
            subscription: toSubscriptionDto(subscription),
          };
        },
      });
    } catch (error) {
      throwSubscriptionError(error);
    }
  }

  async function cancel(
    context: AuthContext | null,
    subscriptionId: string,
    key: string,
  ): Promise<SubscriptionResponse> {
    const access = requireMerchantActor(context);
    const target: SubscriptionTarget = {
      ...access.scope,
      subscription_id: parseSubscriptionId(subscriptionId),
    };
    const route = subscriptionsContract.cancel;

    try {
      return await executeIdempotently<SubscriptionResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":subscriptionId", target.subscription_id),
        body: {},
        responseCode: 200,
        responseSchema: SubscriptionResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const subscription = await cancelSubscription(trx, {
            ...target,
            actor: access.actor,
          });

          return {
            subscription: toSubscriptionDto(subscription),
          };
        },
      });
    } catch (error) {
      throwSubscriptionError(error);
    }
  }

  async function setCancellation(
    context: AuthContext | null,
    subscriptionId: string,
    body: SetSubscriptionCancellationBody,
    key: string,
  ): Promise<SubscriptionResponse> {
    const access = requireMerchantActor(context);
    const target: SubscriptionTarget = {
      ...access.scope,
      subscription_id: parseSubscriptionId(subscriptionId),
    };
    const parsed =
      SetSubscriptionCancellationBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid subscription cancellation schedule.",
      );
    }

    const input = parsed.data;
    const route = subscriptionsContract.setCancellation;

    try {
      return await executeIdempotently<SubscriptionResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":subscriptionId", target.subscription_id),
        body: input,
        responseCode: 200,
        responseSchema: SubscriptionResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const subscription = await setSubscriptionCancellation(
            trx,
            {
              ...target,
              actor: access.actor,
              cancel_at_period_end: input.cancelAtPeriodEnd,
            },
          );

          return {
            subscription: toSubscriptionDto(subscription),
          };
        },
      });
    } catch (error) {
      throwSubscriptionError(error);
    }
  }

  return { create, update, cancel, setCancellation };
}

export type SubscriptionsWriteService = ReturnType<
  typeof createSubscriptionsWriteService
>;