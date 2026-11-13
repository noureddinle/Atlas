import {
  MAX_PAYMENT_LINK_SLUG_LENGTH,
  MAX_PAYMENT_LINK_TITLE_LENGTH,
  MIN_PAYMENT_LINK_SLUG_LENGTH,
  PAYMENT_LINK_SLUG_PATTERN,
} from "@software/shared";
import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { DisplayNameSchema, HttpsUrlSchema } from "../common/text.js";
import { TaxConfigurationSchema } from "../tax-rates/schemas.js";

export const PaymentLinkSlugSchema = z
  .string()
  .min(MIN_PAYMENT_LINK_SLUG_LENGTH)
  .max(MAX_PAYMENT_LINK_SLUG_LENGTH)
  .regex(PAYMENT_LINK_SLUG_PATTERN);
export type PaymentLinkSlug = z.infer<typeof PaymentLinkSlugSchema>;

export const PaymentLinkTitleSchema = DisplayNameSchema.max(MAX_PAYMENT_LINK_TITLE_LENGTH);
export type PaymentLinkTitle = z.infer<typeof PaymentLinkTitleSchema>;

export const PaymentLinkSchema = TaxConfigurationSchema.safeExtend({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  slug: PaymentLinkSlugSchema,
  title: PaymentLinkTitleSchema,
  amountMinor: PositiveMinorAmountSchema.nullable(),
  currency: CurrencySchema,
  active: z.boolean(),
  expiresAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  url: HttpsUrlSchema,
});
export type PaymentLink = z.infer<typeof PaymentLinkSchema>;

export const PublicPaymentLinkSchema = z.strictObject({
  slug: PaymentLinkSlugSchema,
  title: PaymentLinkTitleSchema,
  merchantDisplayName: DisplayNameSchema,
  amountMinor: PositiveMinorAmountSchema.nullable(),
  currency: CurrencySchema,
  expiresAt: TimestampSchema.nullable(),
});
export type PublicPaymentLink = z.infer<typeof PublicPaymentLinkSchema>;
