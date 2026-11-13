import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { LocaleSchema } from "../common/text.js";
import { TaxCalculationSchema, TaxRateSelectionSchema } from "../tax-rates/schemas.js";
import { PaymentLinkSlugSchema, PaymentLinkTitleSchema } from "./schemas.js";

export const PaymentLinkParamsSchema = MerchantModeParamsSchema.extend({
  paymentLinkId: UuidSchema,
});
export type PaymentLinkParams = z.infer<typeof PaymentLinkParamsSchema>;

export const PublicPaymentLinkParamsSchema = z.strictObject({ slug: PaymentLinkSlugSchema });
export type PublicPaymentLinkParams = z.infer<typeof PublicPaymentLinkParamsSchema>;

export const CreatePaymentLinkBodySchema = z
  .strictObject({
    title: PaymentLinkTitleSchema,
    amountMinor: PositiveMinorAmountSchema.nullable(),
    currency: CurrencySchema,
    taxCalculation: TaxCalculationSchema.optional(),
    defaultTaxRateId: TaxRateSelectionSchema.optional(),
    expiresAt: TimestampSchema.optional(),
  })
  .refine(
    (value) => value.taxCalculation !== "manual" || value.defaultTaxRateId === undefined,
    "Tax rate selections require rate-based calculation",
  );
export type CreatePaymentLinkBody = z.infer<typeof CreatePaymentLinkBodySchema>;

export const UpdatePaymentLinkBodySchema = z
  .strictObject({
    title: PaymentLinkTitleSchema.optional(),
    active: z.boolean().optional(),
    taxCalculation: z.literal("rates").optional(),
    defaultTaxRateId: TaxRateSelectionSchema.optional(),
    expiresAt: TimestampSchema.nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one payment link field",
  );
export type UpdatePaymentLinkBody = z.infer<typeof UpdatePaymentLinkBodySchema>;

export const OpenPaymentLinkBodySchema = z.strictObject({
  amountMinor: PositiveMinorAmountSchema.optional(),
  locale: LocaleSchema.optional(),
});
export type OpenPaymentLinkBody = z.infer<typeof OpenPaymentLinkBodySchema>;
