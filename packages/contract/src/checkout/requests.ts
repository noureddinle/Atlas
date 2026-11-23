import {
  MAX_CHECKOUT_ITEM_QUANTITY,
  MAX_CHECKOUT_LIFETIME_SECONDS,
  MAX_CHECKOUT_LINE_ITEMS,
  MIN_CHECKOUT_LIFETIME_SECONDS,
} from "@atlas/shared";
import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  DisplayNameSchema,
  EmailSchema,
  HttpsUrlSchema,
  HttpUrlSchema,
  LocaleSchema,
  PhoneSchema,
} from "../common/text.js";
import { TaxCalculationSchema, TaxRateSelectionSchema } from "../tax-rates/schemas.js";
import { CheckoutOriginValueSchema, CheckoutTokenSchema } from "./schemas.js";

export const CheckoutSessionParamsSchema = MerchantParamsSchema.extend({
  checkoutSessionId: UuidSchema,
});
export type CheckoutSessionParams = z.infer<typeof CheckoutSessionParamsSchema>;

export const PublicCheckoutParamsSchema = z.strictObject({ checkoutToken: CheckoutTokenSchema });
export type PublicCheckoutParams = z.infer<typeof PublicCheckoutParamsSchema>;

const checkoutCreateFields = {
  walletId: UuidSchema,
  locale: LocaleSchema.optional(),
  successUrl: HttpUrlSchema,
  cancelUrl: HttpUrlSchema,
  expiresInSeconds: z
    .number()
    .int()
    .min(MIN_CHECKOUT_LIFETIME_SECONDS)
    .max(MAX_CHECKOUT_LIFETIME_SECONDS)
    .optional(),
};

export const CreatePriceCheckoutSessionBodySchema = z
  .strictObject({
    ...checkoutCreateFields,
    priceId: UuidSchema,
    customerId: UuidSchema,
    quantity: z.number().int().min(1).max(MAX_CHECKOUT_ITEM_QUANTITY).optional(),
    taxCalculation: TaxCalculationSchema.optional(),
    defaultTaxRateId: TaxRateSelectionSchema.optional(),
  })
  .refine((value) => value.taxCalculation !== "manual" || value.defaultTaxRateId === undefined, {
    message: "Tax rate selections require rate-based calculation",
    path: ["taxCalculation"],
  });

export type CreatePriceCheckoutSessionBody = z.infer<typeof CreatePriceCheckoutSessionBodySchema>;

const CreatePricedCheckoutSessionBodySchema = z
  .strictObject({
    ...checkoutCreateFields,
    customerId: UuidSchema.optional(),
    amountMinor: PositiveMinorAmountSchema,
    currency: CurrencySchema,
    taxCalculation: TaxCalculationSchema.optional(),
    defaultTaxRateId: TaxRateSelectionSchema.optional(),
    lineItems: z
      .array(
        z.strictObject({
          name: DisplayNameSchema,
          quantity: z.number().int().min(1).max(MAX_CHECKOUT_ITEM_QUANTITY),
          unitAmountMinor: MinorAmountSchema,
          imageUrl: HttpsUrlSchema.optional(),
          taxRateId: TaxRateSelectionSchema.optional(),
        }),
      )
      .min(1)
      .max(MAX_CHECKOUT_LINE_ITEMS)
      .optional(),
  })
  .superRefine((value, ctx) => {
    const selection =
      value.defaultTaxRateId !== undefined ||
      value.lineItems?.some((item) => item.taxRateId !== undefined) === true;
    if (value.taxCalculation === "manual" && selection) {
      ctx.addIssue({
        code: "custom",
        path: ["taxCalculation"],
        message: "Tax rate selections require rate-based calculation",
      });
    }
    if ((selection || value.taxCalculation === "rates") && value.lineItems === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["lineItems"],
        message: "Rate-based checkout requires quoted line items",
      });
    }
  });

/** The server resolves all financial and customer fields from the issued invoice. */
export const CreateInvoiceCheckoutSessionBodySchema = z.strictObject({
  ...checkoutCreateFields,
  invoiceId: UuidSchema,
});
export type CreateInvoiceCheckoutSessionBody = z.infer<
  typeof CreateInvoiceCheckoutSessionBodySchema
>;

export const CreateCheckoutSessionBodySchema = z.union([
  CreateInvoiceCheckoutSessionBodySchema,
  CreatePriceCheckoutSessionBodySchema,
  CreatePricedCheckoutSessionBodySchema,
]);

export type CreateCheckoutSessionBody = z.infer<typeof CreateCheckoutSessionBodySchema>;

export const PayCheckoutBodySchema = z.strictObject({
  customerName: DisplayNameSchema.optional(),
  customerEmail: EmailSchema.optional(),
  customerPhone: PhoneSchema.optional(),
});
export type PayCheckoutBody = z.infer<typeof PayCheckoutBodySchema>;

export const CheckoutOriginParamsSchema = MerchantParamsSchema.extend({
  checkoutOriginId: UuidSchema,
});
export type CheckoutOriginParams = z.infer<typeof CheckoutOriginParamsSchema>;

export const CreateCheckoutOriginBodySchema = z.strictObject({
  origin: CheckoutOriginValueSchema,
});
export type CreateCheckoutOriginBody = z.infer<typeof CreateCheckoutOriginBodySchema>;

export const UpdateCheckoutOriginBodySchema = z.strictObject({
  active: z.boolean(),
});
export type UpdateCheckoutOriginBody = z.infer<typeof UpdateCheckoutOriginBodySchema>;

export const ListCheckoutOriginsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListCheckoutOriginsQuery = z.infer<typeof ListCheckoutOriginsQuerySchema>;
