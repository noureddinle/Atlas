import { z } from "zod";
import {
  BillingQuantitySchema,
  CurrencySchema,
  EnvironmentModeSchema,
  TimestampSchema,
  technicalMetadataSchema,
  UuidSchema,
} from "../common/index.js";
import { TaxConfigurationSchema } from "../tax-rates/schemas.js";

export const SubscriptionStatusSchema = z.enum([
  "pending",
  "active",
  "past_due",
  "paused",
  "canceled",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;
export const SubscriptionMetadataSchema = technicalMetadataSchema();
export const SubscriptionSchema = TaxConfigurationSchema.safeExtend({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  customerId: UuidSchema,
  priceId: UuidSchema,
  currency: CurrencySchema,
  quantity: BillingQuantitySchema,
  status: SubscriptionStatusSchema,
  billingAnchorAt: TimestampSchema,
  currentPeriodStart: TimestampSchema,
  currentPeriodEnd: TimestampSchema,
  nextInvoiceAt: TimestampSchema.nullable(),
  cancelAtPeriodEnd: z.boolean(),
  canceledAt: TimestampSchema.nullable(),
  metadata: SubscriptionMetadataSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
})
  .refine(
    (value) =>
      Date.parse(value.billingAnchorAt) <= Date.parse(value.currentPeriodStart) &&
      Date.parse(value.currentPeriodEnd) > Date.parse(value.currentPeriodStart),
    "Subscription period must follow its billing anchor",
  )
  .refine((value) => {
    if (value.status === "canceled")
      return value.canceledAt !== null && value.nextInvoiceAt === null && !value.cancelAtPeriodEnd;
    if (value.canceledAt !== null) return false;
    return value.status === "paused" ? value.nextInvoiceAt === null : value.nextInvoiceAt !== null;
  }, "Subscription status must match its invoice and cancellation schedule");
export type Subscription = z.infer<typeof SubscriptionSchema>;

export type SubscriptionMetadata = z.infer<typeof SubscriptionMetadataSchema>;
