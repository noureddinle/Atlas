import {
  checkoutEventTypes,
  merchantEventTypes,
  paymentEventTypes,
  paymentLinkEventTypes,
  payoutEventTypes,
  refundEventTypes,
  settlementEventTypes,
} from "@software/shared";
import { z } from "zod";
import { CheckoutSessionSchema } from "../checkout/schemas.js";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaymentLinkSchema } from "../payment-links/schemas.js";
import { PaymentSchema } from "../payments/schemas.js";
import { PayoutSchema } from "../payouts/schemas.js";
import { RefundSchema } from "../refunds/schemas.js";
import { SettlementSchema } from "../settlements/schemas.js";

export const EventTypeSchema = z.enum(merchantEventTypes);
export type EventType = z.infer<typeof EventTypeSchema>;

// Stored events are immutable. Deliver historical payout snapshots without
// changing the payload for an event ID that may already have been delivered.
const { id, merchantId, walletId, accountId, ...payoutStateFields } = PayoutSchema.shape;
const PayoutEventSnapshotSchema = z.union([
  PayoutSchema,
  z.strictObject({ id, merchantId, walletId, bankAccountId: accountId, ...payoutStateFields }),
]);

const eventFields = {
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  createdAt: TimestampSchema,
  apiVersion: z.literal("v1"),
};
export const MerchantEventSchema = z
  .discriminatedUnion("type", [
    z.strictObject({
      ...eventFields,
      type: z.enum(paymentEventTypes),
      data: z.strictObject({ payment: PaymentSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(refundEventTypes),
      data: z.strictObject({ refund: RefundSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(payoutEventTypes),
      data: z.strictObject({ payout: PayoutEventSnapshotSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(checkoutEventTypes),
      data: z.strictObject({ checkoutSession: CheckoutSessionSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(paymentLinkEventTypes),
      data: z.strictObject({ paymentLink: PaymentLinkSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(settlementEventTypes),
      data: z.strictObject({ settlement: SettlementSchema }),
    }),
  ])
  .refine((event) => {
    const status = event.type.slice(event.type.indexOf(".") + 1);
    if ("payment" in event.data) return event.data.payment.status === status;
    if ("refund" in event.data) return event.data.refund.status === status;
    if ("payout" in event.data) return event.data.payout.status === status;
    if ("checkoutSession" in event.data) {
      return event.data.checkoutSession.status === (status === "completed" ? "complete" : status);
    }
    if ("paymentLink" in event.data && event.type === "payment_link.deactivated") {
      return !event.data.paymentLink.active;
    }
    return true;
  }, "Event type must match the resource status");
export type MerchantEvent = z.infer<typeof MerchantEventSchema>;
