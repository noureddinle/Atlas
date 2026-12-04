import { MAX_INT64 } from "@atlas/shared";
import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingPeriodSchema,
  BillingQuantitySchema,
  CurrencySchema,
  MerchantParamsSchema,
  PaginationQuerySchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { TaxRateSelectionSchema } from "../tax-rates/schemas.js";
import {
  InvoiceBillingDetailsSchema,
  InvoiceItemDescriptionSchema,
  InvoiceMetadataSchema,
  InvoiceNumberSchema,
  InvoiceStatusSchema,
  InvoiceTaxCalculationSchema,
} from "./schemas.js";

export const MAX_INVOICE_ITEMS = 200;
export const InvoiceParamsSchema = MerchantParamsSchema.extend({ invoiceId: UuidSchema });
export type InvoiceParams = z.infer<typeof InvoiceParamsSchema>;

export const InvoiceItemInputSchema = z.union([
  z.strictObject({
    priceId: UuidSchema,
    quantity: BillingQuantitySchema,
    description: InvoiceItemDescriptionSchema,
    taxRateId: TaxRateSelectionSchema.optional(),
  }),
  z
    .strictObject({
      priceId: z.null().optional(),
      quantity: BillingQuantitySchema,
      description: InvoiceItemDescriptionSchema,
      unitAmountMinor: BillingMinorAmountSchema,
      taxRateId: TaxRateSelectionSchema.optional(),
    })
    .refine(
      (value) =>
        Number.isInteger(value.quantity) &&
        value.quantity > 0 &&
        value.quantity <= 2147483647 &&
        /^(0|[1-9][0-9]{0,18})$/.test(value.unitAmountMinor) &&
        BigInt(value.unitAmountMinor) * BigInt(value.quantity) <= MAX_INT64,
      "Invoice line total exceeds BIGINT bounds",
    ),
]);
export type InvoiceItemInput = z.infer<typeof InvoiceItemInputSchema>;

const draftFields = {
  number: InvoiceNumberSchema.nullable().optional(),
  billingDetails: InvoiceBillingDetailsSchema.nullable().optional(),
  discountMinor: BillingMinorAmountSchema.optional(),
  taxMinor: BillingMinorAmountSchema.optional(),
  taxCalculation: InvoiceTaxCalculationSchema.optional(),
  defaultTaxRateId: TaxRateSelectionSchema.optional(),
  period: BillingPeriodSchema.nullable().optional(),
  dueAt: TimestampSchema.nullable().optional(),
  metadata: InvoiceMetadataSchema.optional(),
};
const CreateInvoiceFieldsSchema = z.strictObject({
  customerId: UuidSchema,
  currency: CurrencySchema,
  ...draftFields,
  items: z.array(InvoiceItemInputSchema).max(MAX_INVOICE_ITEMS).optional(),
});
export const CreateInvoiceBodySchema = CreateInvoiceFieldsSchema.superRefine((value, ctx) => {
  const selection =
    value.defaultTaxRateId !== undefined ||
    value.items?.some((item) => item.taxRateId !== undefined) === true;
  if (value.taxMinor !== undefined && (value.taxCalculation === "rates" || selection)) {
    ctx.addIssue({
      code: "custom",
      path: ["taxMinor"],
      message: "Manual tax amounts cannot be combined with rate-based tax calculation",
    });
  }
  if (value.taxCalculation === "manual" && selection) {
    ctx.addIssue({
      code: "custom",
      path: ["taxCalculation"],
      message: "Tax rate selections require rate-based calculation",
    });
  }
});
export type CreateInvoiceBody = z.infer<typeof CreateInvoiceBodySchema>;
export const UpdateInvoiceDraftBodySchema = z
  .strictObject({ ...draftFields, taxCalculation: z.literal("rates").optional() })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one draft invoice field",
  )
  .refine(
    (value) =>
      value.taxMinor === undefined ||
      (value.taxCalculation === undefined && value.defaultTaxRateId === undefined),
    "Manual tax amounts cannot be combined with rate-based tax settings",
  );
export type UpdateInvoiceDraftBody = z.infer<typeof UpdateInvoiceDraftBodySchema>;
export const ReplaceInvoiceItemsBodySchema = z.strictObject({
  items: z.array(InvoiceItemInputSchema).max(MAX_INVOICE_ITEMS),
});
export type ReplaceInvoiceItemsBody = z.infer<typeof ReplaceInvoiceItemsBodySchema>;
export const UpdateInvoiceMetadataBodySchema = z.strictObject({ metadata: InvoiceMetadataSchema });
export type UpdateInvoiceMetadataBody = z.infer<typeof UpdateInvoiceMetadataBodySchema>;
export const ListInvoicesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  customerId: UuidSchema.optional(),
  subscriptionId: UuidSchema.optional(),
  status: InvoiceStatusSchema.optional(),
});
export type ListInvoicesQuery = z.infer<typeof ListInvoicesQuerySchema>;
export const ListInvoicePaymentsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
});
export type ListInvoicePaymentsQuery = z.infer<typeof ListInvoicePaymentsQuerySchema>;
