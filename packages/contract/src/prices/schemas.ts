import { z } from "zod";
import {
  BillingPositiveMinorAmountSchema,
  CatalogueMetadataSchema,
  CurrencySchema,
  EnvironmentModeSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const PricingTypeSchema = z.enum(["one_time", "recurring"]);
export type PricingType = z.infer<typeof PricingTypeSchema>;
export const BillingIntervalSchema = z.enum(["day", "week", "month", "year"]);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;
export const BillingIntervalCountSchema = z.number().int().min(1).max(365);
export const PriceMetadataSchema = CatalogueMetadataSchema;

const PriceBaseSchema = z.strictObject({
  id: UuidSchema,
  productId: UuidSchema,
  planId: UuidSchema.nullable(),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  currency: CurrencySchema,
  unitAmountMinor: BillingPositiveMinorAmountSchema,
  active: z.boolean(),
  metadata: PriceMetadataSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export const PriceSchema = z.discriminatedUnion("pricingType", [
  PriceBaseSchema.extend({
    pricingType: z.literal("one_time"),
    billingInterval: z.null(),
    intervalCount: z.null(),
  }),
  PriceBaseSchema.extend({
    pricingType: z.literal("recurring"),
    billingInterval: BillingIntervalSchema,
    intervalCount: BillingIntervalCountSchema,
  }),
]);
export type Price = z.infer<typeof PriceSchema>;

export type BillingIntervalCount = z.infer<typeof BillingIntervalCountSchema>;
export type PriceMetadata = z.infer<typeof PriceMetadataSchema>;
