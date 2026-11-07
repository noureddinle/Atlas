export const paymentStatuses = [
  "created",
  "pending",
  "succeeded",
  "failed",
  "canceled",
  "refunded",
  "partially_refunded",
] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const allowedTransitions: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> =
  Object.freeze({
    created: Object.freeze(["pending"] as const),
    pending: Object.freeze(["succeeded", "failed", "canceled"] as const),
    succeeded: Object.freeze(["refunded", "partially_refunded"] as const),
    failed: Object.freeze([]),
    canceled: Object.freeze([]),
    refunded: Object.freeze([]),
    partially_refunded: Object.freeze([]),
  });

/** Caller must also insert payment_events in the same transaction as the status update. */
export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return allowedTransitions[from]?.includes(to) ?? false;
}
