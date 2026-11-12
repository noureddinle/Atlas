import {
  assertBillingMetadata,
  assertBillingPeriod,
  assertBillingQuantity,
  billingAuditContext,
  billingCurrency,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { assertValidDate } from "../shared/validation.js";
import type { CreateSubscriptionInput, SubscriptionStatus } from "./types.js";

export function assertSubscriptionStatus(value: SubscriptionStatus): void {
  if (!["pending", "active", "past_due", "paused", "canceled"].includes(value))
    throw new RangeError("Unknown subscription status");
}

export function normalizeCreateSubscription(input: CreateSubscriptionInput) {
  const scope = billingScope(input);
  billingAuditContext(input);
  assertBillingPeriod(input.current_period_start, input.current_period_end);
  assertValidDate(input.billing_anchor_at, "Subscription billing anchor");
  assertValidDate(input.next_invoice_at, "Subscription next invoice time");
  if (input.billing_anchor_at.getTime() > input.current_period_start.getTime())
    throw new RangeError("Subscription billing anchor must not follow the period start");
  const quantity = input.quantity ?? 1;
  assertBillingQuantity(quantity);
  if (input.metadata !== undefined) assertBillingMetadata(input.metadata);
  return {
    ...scope,
    customer_id: billingUuid(input.customer_id),
    price_id: billingUuid(input.price_id),
    currency: billingCurrency(input.currency),
    quantity,
    billing_anchor_at: input.billing_anchor_at,
    current_period_start: input.current_period_start,
    current_period_end: input.current_period_end,
    next_invoice_at: input.next_invoice_at,
    metadata: input.metadata ?? {},
  };
}
