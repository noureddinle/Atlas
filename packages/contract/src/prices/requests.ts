import { z } from "zod";
import {
  BillingPositiveMinorAmountSchema,
  CurrencySchema,
  PaginationQuerySchema,
  UuidSchema,
} from "../common/index.js";
import { ProductParamsSchema } from "../products/index.js";
import {
  BillingIntervalCountSchema,
  BillingIntervalSchema,
  PriceMetadataSchema,
  PricingTypeSchema,
} from "./schemas.js";

export const PriceParamsSchema = ProductParamsSchema.extend({ priceId: UuidSchema });
export type PriceParams = z.infer<typeof PriceParamsSchema>;
const CreatePriceBaseSchema = z.strictObject({
  currency: CurrencySchema,
  unitAmountMinor: BillingPositiveMinorAmountSchema,
  planId: UuidSchema.nullable().optional(),
  metadata: PriceMetadataSchema.optional(),
});
export const CreatePriceBodySchema = z.discriminatedUnion("pricingType", [
  CreatePriceBaseSchema.extend({ pricingType: z.literal("one_time") }),
  CreatePriceBaseSchema.extend({
    pricingType: z.literal("recurring"),
    billingInterval: BillingIntervalSchema,
    intervalCount: BillingIntervalCountSchema,
  }),
]);
export type CreatePriceBody = z.infer<typeof CreatePriceBodySchema>;
export const UpdatePriceBodySchema = z.strictObject({ metadata: PriceMetadataSchema });
export type UpdatePriceBody = z.infer<typeof UpdatePriceBodySchema>;
export const ChangePriceStatusBodySchema = z.strictObject({ active: z.boolean() });
export type ChangePriceStatusBody = z.infer<typeof ChangePriceStatusBodySchema>;
export const ListPricesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
  planId: UuidSchema.optional(),
  pricingType: PricingTypeSchema.optional(),
});
export type ListPricesQuery = z.infer<typeof ListPricesQuerySchema>;
