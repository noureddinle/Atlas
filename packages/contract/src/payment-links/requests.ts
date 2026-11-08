import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { DisplayNameSchema, LocaleSchema } from "../common/text.js";
import { PaymentLinkSlugSchema } from "./schemas.js";

export const PaymentLinkParamsSchema = MerchantModeParamsSchema.extend({
  paymentLinkId: UuidSchema,
});
export type PaymentLinkParams = z.infer<typeof PaymentLinkParamsSchema>;

export const PublicPaymentLinkParamsSchema = z.strictObject({ slug: PaymentLinkSlugSchema });
export type PublicPaymentLinkParams = z.infer<typeof PublicPaymentLinkParamsSchema>;

export const CreatePaymentLinkBodySchema = z.strictObject({
  title: DisplayNameSchema,
  amountMinor: PositiveMinorAmountSchema.nullable(),
  currency: CurrencySchema,
  expiresAt: TimestampSchema.optional(),
});
export type CreatePaymentLinkBody = z.infer<typeof CreatePaymentLinkBodySchema>;

export const UpdatePaymentLinkBodySchema = z
  .strictObject({
    title: DisplayNameSchema.optional(),
    active: z.boolean().optional(),
    expiresAt: TimestampSchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one payment link field");
export type UpdatePaymentLinkBody = z.infer<typeof UpdatePaymentLinkBodySchema>;

export const OpenPaymentLinkBodySchema = z.strictObject({
  amountMinor: PositiveMinorAmountSchema.optional(),
  locale: LocaleSchema.optional(),
});
export type OpenPaymentLinkBody = z.infer<typeof OpenPaymentLinkBodySchema>;
