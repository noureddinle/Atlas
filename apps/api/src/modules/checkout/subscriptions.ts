import {
  BillingIntervalCountSchema,
  BillingIntervalSchema,
  type CreatePriceCheckoutSessionBody,
} from "@atlas/contract";
import { createSubscription, type DatabaseTransaction, type Subscription } from "@atlas/db";
import { AppError, calculateSubscriptionPeriod } from "@atlas/shared";
import type { MerchantActor } from "../merchants/access/index.js";
import { toTaxConfigurationInput } from "../tax-rates/index.js";
import type { resolveCheckoutPrice } from "./prices.js";

type CheckoutPrice = Awaited<ReturnType<typeof resolveCheckoutPrice>>;

export async function createCheckoutSubscription(
  trx: DatabaseTransaction,
  access: Pick<MerchantActor, "scope" | "actor">,
  input: CreatePriceCheckoutSessionBody,
  resolved: CheckoutPrice,
): Promise<Subscription> {
  const { price, quantity, currency } = resolved;

  if (
    price.merchant_id !== access.scope.merchant_id ||
    price.id !== input.priceId.toLowerCase() ||
    price.pricing_type !== "recurring"
  ) {
    throw new AppError("conflict", "Selected price is unavailable for subscription checkout.");
  }

  const interval = BillingIntervalSchema.safeParse(price.billing_interval);
  const count = BillingIntervalCountSchema.safeParse(price.interval_count);

  if (!interval.success || !count.success) {
    throw new AppError("conflict", "Recurring price has invalid billing terms.");
  }

  const billingAnchorAt = new Date();
  const period = calculateSubscriptionPeriod({
    billingAnchorAt,
    billingInterval: interval.data,
    intervalCount: count.data,
  });

  return createSubscription(trx, {
    ...access.scope,
    actor: access.actor,
    customer_id: input.customerId.toLowerCase(),
    price_id: price.id,
    currency,
    quantity,
    ...toTaxConfigurationInput(input),
    billing_anchor_at: billingAnchorAt,
    current_period_start: period.start,
    current_period_end: period.end,
    next_invoice_at: period.start,
  });
}
