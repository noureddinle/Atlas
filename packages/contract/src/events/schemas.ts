import {
  accountApplicationEventTypes,
  checkoutEventTypes,
  invoiceEventTypes,
  merchantEventTypes,
  paymentEventTypes,
  paymentLinkEventTypes,
  payoutEventTypes,
  refundEventTypes,
  settlementEventTypes,
  subscriptionEventTypes,
} from "@atlas/shared";
import { z } from "zod";
import { AccountApplicationSchema } from "../account-applications/schemas.js";
import { CheckoutSessionSchema } from "../checkout/schemas.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { InvoiceSchema } from "../invoices/schemas.js";
import { PaymentLinkSchema } from "../payment-links/schemas.js";
import { PaymentSchema } from "../payments/schemas.js";
import { PayoutSchema } from "../payouts/schemas.js";
import { RefundSchema } from "../refunds/schemas.js";
import { SettlementSchema } from "../settlements/schemas.js";
import { SubscriptionSchema } from "../subscriptions/schemas.js";

export const EventTypeSchema = z.enum(merchantEventTypes);
export type EventType = z.infer<typeof EventTypeSchema>;

const eventFields = {
  id: UuidSchema,
  merchantId: UuidSchema,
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
      data: z.strictObject({ payout: PayoutSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(checkoutEventTypes),
      data: z.strictObject({ checkoutSession: CheckoutSessionSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(invoiceEventTypes),
      data: z.strictObject({ invoice: InvoiceSchema }),
    }),
    z.strictObject({
      ...eventFields,
      type: z.enum(subscriptionEventTypes),
      data: z.strictObject({ subscription: SubscriptionSchema }),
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
    z.strictObject({
      ...eventFields,
      type: z.enum(accountApplicationEventTypes),
      data: z.strictObject({ accountApplication: AccountApplicationSchema }),
    }),
  ])
  .refine((event) => {
    const status = event.type.slice(event.type.indexOf(".") + 1);

    if ("payment" in event.data) {
      return event.data.payment.status === status;
    }

    if ("refund" in event.data) {
      return event.data.refund.status === status;
    }

    if ("payout" in event.data) {
      const payout = event.data.payout;

      if (event.type === "payout.returned") {
        return payout.status === "paid" && payout.return !== null;
      }

      return payout.status === status && payout.return === null;
    }

    if ("checkoutSession" in event.data) {
      return event.data.checkoutSession.status === (status === "completed" ? "complete" : status);
    }

    if ("invoice" in event.data) {
      const invoice = event.data.invoice;

      if (event.type === "invoice.issued") {
        return (
          invoice.status === "open" || (invoice.status === "paid" && invoice.totalMinor === "0")
        );
      }

      return invoice.status === "paid";
    }

    if ("subscription" in event.data) {
      return event.data.subscription.status === (status === "activated" ? "active" : status);
    }

    if ("accountApplication" in event.data) {
      return event.data.accountApplication.status === status;
    }

    if ("paymentLink" in event.data && event.type === "payment_link.deactivated") {
      return !event.data.paymentLink.active;
    }

    return true;
  }, "Event type must match the resource state");

export type MerchantEvent = z.infer<typeof MerchantEventSchema>;
