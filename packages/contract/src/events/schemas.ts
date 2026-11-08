import { z } from "zod";
import { CheckoutSessionSchema } from "../checkout/schemas.js";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaymentSchema } from "../payments/schemas.js";
import { PayoutSchema } from "../payouts/schemas.js";
import { RefundSchema } from "../refunds/schemas.js";
import { SettlementSchema } from "../settlements/schemas.js";

export const EventTypeSchema = z.enum([
  "payment.created",
  "payment.pending",
  "payment.succeeded",
  "payment.failed",
  "payment.canceled",
  "payment.refunded",
  "payment.partially_refunded",
  "refund.requested",
  "refund.pending",
  "refund.succeeded",
  "refund.failed",
  "refund.canceled",
  "payout.requested",
  "payout.processing",
  "payout.paid",
  "payout.failed",
  "payout.canceled",
  "checkout.completed",
  "checkout.expired",
  "settlement.confirmed",
]);
export type EventType = z.infer<typeof EventTypeSchema>;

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
      type: z.enum([
        "payment.created",
        "payment.pending",
        "payment.succeeded",
        "payment.failed",
        "payment.canceled",
        "payment.refunded",
        "payment.partially_refunded",
      ]),
      data: z.strictObject({ payment: PaymentSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum([
        "refund.requested",
        "refund.pending",
        "refund.succeeded",
        "refund.failed",
        "refund.canceled",
      ]),
      data: z.strictObject({ refund: RefundSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum([
        "payout.requested",
        "payout.processing",
        "payout.paid",
        "payout.failed",
        "payout.canceled",
      ]),
      data: z.strictObject({ payout: PayoutSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(["checkout.completed", "checkout.expired"]),
      data: z.strictObject({ checkoutSession: CheckoutSessionSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.literal("settlement.confirmed"),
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
    return true;
  }, "Event type must match the resource status");
export type MerchantEvent = z.infer<typeof MerchantEventSchema>;
