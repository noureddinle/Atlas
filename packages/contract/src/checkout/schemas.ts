import { MAX_CHECKOUT_ITEM_QUANTITY, MAX_CHECKOUT_LINE_ITEMS } from "@atlas/shared";
import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";
import { DisplayNameSchema, HttpsUrlSchema, HttpUrlSchema, LocaleSchema } from "../common/text.js";
import { BillingIntervalCountSchema, BillingIntervalSchema } from "../prices/schemas.js";
import { TaxConfigurationSchema, TaxLineSnapshotSchema } from "../tax-rates/schemas.js";

export const CheckoutStatusSchema = z.enum([
  "open",
  "redirected",
  "complete",
  "expired",
  "canceled",
]);
export type CheckoutStatus = z.infer<typeof CheckoutStatusSchema>;

export const CheckoutTokenSchema = z
  .string()
  .min(32)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+$/);
export type CheckoutToken = z.infer<typeof CheckoutTokenSchema>;

const checkoutTotals = {
  subtotalMinor: MinorAmountSchema.optional(),
  discountMinor: MinorAmountSchema.optional(),
  taxMinor: MinorAmountSchema.optional(),
  inclusiveTaxMinor: MinorAmountSchema.optional(),
  issuerVatStatus: z.enum(["registered", "exempt", "out_of_scope"]).nullable().optional(),
};

export const CheckoutLineItemSchema = z.strictObject({
  name: DisplayNameSchema,
  quantity: z.number().int().min(1).max(MAX_CHECKOUT_ITEM_QUANTITY),
  unitAmountMinor: MinorAmountSchema,
  imageUrl: HttpsUrlSchema.nullable(),
  tax: TaxLineSnapshotSchema.nullable().optional(),
});
export type CheckoutLineItem = z.infer<typeof CheckoutLineItemSchema>;

export const CheckoutRecurringBillingSchema = z.strictObject({
  billingInterval: BillingIntervalSchema,
  intervalCount: BillingIntervalCountSchema,
});
export type CheckoutRecurringBilling = z.infer<typeof CheckoutRecurringBillingSchema>;

export const CheckoutSessionSchema = TaxConfigurationSchema.safeExtend({
  ...checkoutTotals,
  id: UuidSchema,
  merchantId: UuidSchema,
  status: CheckoutStatusSchema,
  paymentId: UuidSchema.nullable(),
  paymentLinkId: UuidSchema.nullable(),
  invoiceId: UuidSchema.nullable().optional(),
  customerId: UuidSchema.nullable().optional(),
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  locale: LocaleSchema,
  expiresAt: TimestampSchema,
  completedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
});
export type CheckoutSession = z.infer<typeof CheckoutSessionSchema>;

export const PublicCheckoutSessionSchema = z.strictObject({
  ...checkoutTotals,
  status: CheckoutStatusSchema,
  merchantDisplayName: DisplayNameSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  locale: LocaleSchema,
  recurring: CheckoutRecurringBillingSchema.nullable(),
  lineItems: z.array(CheckoutLineItemSchema).max(MAX_CHECKOUT_LINE_ITEMS),
  expiresAt: TimestampSchema,
  completedAt: TimestampSchema.nullable(),
});
export type PublicCheckoutSession = z.infer<typeof PublicCheckoutSessionSchema>;

export const HostedPaymentRedirectSchema = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("GET"), url: HttpsUrlSchema }),
  z.strictObject({
    method: z.literal("POST"),
    url: HttpsUrlSchema,
    fields: z.record(z.string().min(1).max(128), z.string().max(4096)),
  }),
]);
export type HostedPaymentRedirect = z.infer<typeof HostedPaymentRedirectSchema>;

// biome-ignore lint/suspicious/noControlCharactersInRegex: URL input must reject control characters.
const ORIGIN_PATTERN = /^https?:\/\/[^/?#@*\\\s\u0000-\u001f\u007f]+\/?$/i;
const MAX_ORIGIN_BYTES = 2048;
const encoder = new TextEncoder();

export const CheckoutOriginValueSchema = HttpUrlSchema.regex(
  ORIGIN_PATTERN,
  "Checkout origin must not contain credentials, paths, queries, fragments or wildcards",
)
  .refine((value) => {
    try {
      const url = new URL(value);

      return (
        encoder.encode(value).byteLength <= MAX_ORIGIN_BYTES &&
        encoder.encode(url.origin).byteLength <= MAX_ORIGIN_BYTES &&
        !url.hostname.includes("*")
      );
    } catch {
      return false;
    }
  }, "Checkout origin must contain a valid host within 2048 UTF-8 bytes")
  .refine((value) => value.toLowerCase().startsWith("https://"), "Checkout origins must use HTTPS");

export type CheckoutOriginValue = z.infer<typeof CheckoutOriginValueSchema>;

export const CheckoutOriginSchema = z
  .strictObject({
    id: UuidSchema,
    merchantId: UuidSchema,
    origin: CheckoutOriginValueSchema.refine(
      (value) => URL.canParse(value) && new URL(value).origin === value,
      "Checkout origin must be canonical",
    ),
    active: z.boolean(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine((value) => value.origin.startsWith("https://"), {
    message: "Checkout origins must use HTTPS",
    path: ["origin"],
  });

export type CheckoutOrigin = z.infer<typeof CheckoutOriginSchema>;
