import type { Subscription as SubscriptionDto } from "@software/contract";
import { SubscriptionSchema } from "@software/contract";
import type { Subscription } from "@software/db";

export function toSubscriptionDto(subscription: Subscription): SubscriptionDto {
  return SubscriptionSchema.parse({
    id: subscription.id,
    merchantId: subscription.merchant_id,
    mode: subscription.mode,
    customerId: subscription.customer_id,
    priceId: subscription.price_id,
    currency: subscription.currency,
    taxCalculation: subscription.tax_calculation,
    defaultTaxRateId: subscription.default_tax_rate_id,
    quantity: subscription.quantity,
    status: subscription.status,
    billingAnchorAt: subscription.billing_anchor_at.toISOString(),
    currentPeriodStart: subscription.current_period_start.toISOString(),
    currentPeriodEnd: subscription.current_period_end.toISOString(),
    nextInvoiceAt: subscription.next_invoice_at?.toISOString() ?? null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    canceledAt: subscription.canceled_at?.toISOString() ?? null,
    metadata: subscription.metadata,
    createdAt: subscription.created_at.toISOString(),
    updatedAt: subscription.updated_at.toISOString(),
  });
}
