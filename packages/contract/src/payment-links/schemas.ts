import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { DisplayNameSchema, HttpsUrlSchema } from "../common/text.js";

export const PaymentLinkSlugSchema = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
export type PaymentLinkSlug = z.infer<typeof PaymentLinkSlugSchema>;

export const PaymentLinkSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  slug: PaymentLinkSlugSchema,
  title: DisplayNameSchema,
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
  title: DisplayNameSchema,
  merchantDisplayName: DisplayNameSchema,
  amountMinor: PositiveMinorAmountSchema.nullable(),
  currency: CurrencySchema,
  expiresAt: TimestampSchema.nullable(),
});
export type PublicPaymentLink = z.infer<typeof PublicPaymentLinkSchema>;
