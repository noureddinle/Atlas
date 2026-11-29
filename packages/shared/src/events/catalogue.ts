export const paymentEventTypes = [
  "payment.created",
  "payment.pending",
  "payment.succeeded",
  "payment.failed",
  "payment.canceled",
  "payment.refunded",
  "payment.partially_refunded",
] as const;

export const refundEventTypes = [
  "refund.requested",
  "refund.pending",
  "refund.succeeded",
  "refund.failed",
  "refund.canceled",
] as const;

export const payoutEventTypes = [
  "payout.requested",
  "payout.processing",
  "payout.paid",
  "payout.returned",
  "payout.failed",
  "payout.canceled",
] as const;

export const checkoutEventTypes = [
  "checkout.completed",
  "checkout.expired",
  "checkout.canceled",
] as const;

export const invoiceEventTypes = ["invoice.issued", "invoice.paid"] as const;

export const subscriptionEventTypes = [
  "subscription.activated",
  "subscription.past_due",
  "subscription.canceled",
] as const;

export const paymentLinkEventTypes = ["payment_link.created", "payment_link.deactivated"] as const;

export const settlementEventTypes = ["settlement.confirmed"] as const;

export const accountApplicationEventTypes = [
  "account_application.submitted",
  "account_application.under_review",
  "account_application.approved",
  "account_application.rejected",
] as const;

export const merchantEventTypes = [
  ...paymentEventTypes,
  ...refundEventTypes,
  ...payoutEventTypes,
  ...checkoutEventTypes,
  ...invoiceEventTypes,
  ...subscriptionEventTypes,
  ...paymentLinkEventTypes,
  ...settlementEventTypes,
  ...accountApplicationEventTypes,
] as const;

export type MerchantEventType = (typeof merchantEventTypes)[number];

export const MAX_WEBHOOK_EVENT_SUBSCRIPTIONS = 50;
