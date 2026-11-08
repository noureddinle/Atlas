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
  "payout.failed",
  "payout.canceled",
] as const;

export const checkoutEventTypes = [
  "checkout.completed",
  "checkout.expired",
  "checkout.canceled",
] as const;

export const paymentLinkEventTypes = ["payment_link.created", "payment_link.deactivated"] as const;
export const settlementEventTypes = ["settlement.confirmed"] as const;

export const merchantEventTypes = [
  ...paymentEventTypes,
  ...refundEventTypes,
  ...payoutEventTypes,
  ...checkoutEventTypes,
  ...paymentLinkEventTypes,
  ...settlementEventTypes,
] as const;

export type MerchantEventType = (typeof merchantEventTypes)[number];

export const MAX_WEBHOOK_EVENT_SUBSCRIPTIONS = 50;
