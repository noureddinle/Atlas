import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingQuantitySchema,
  CatalogueDescriptionSchema,
  CatalogueNameSchema,
  CurrencySchema,
  EmailSchema,
  EnvironmentModeSchema,
  MinorAmountSchema,
  PhoneSchema,
  TimestampSchema,
  technicalMetadataSchema,
  UuidSchema,
} from "../common/index.js";

export const InvoiceStatusSchema = z.enum(["draft", "open", "paid", "void", "uncollectible"]);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;
export const InvoiceMetadataSchema = technicalMetadataSchema();
export const InvoiceNumberSchema = z
  .string()
  .min(1)
  .refine(
    (value) => value.trim().length > 0 && [...value].length <= 64 && !/\p{Cc}/u.test(value),
    "Invoice number must contain 1-64 characters without controls",
  );
export const InvoiceItemDescriptionSchema = CatalogueDescriptionSchema.refine(
  (value) => value.trim().length > 0,
  "Invoice descriptions must not be blank",
);

const PartyTextSchema = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (value) => value.trim().length > 0 && !/\p{Cc}/u.test(value),
    "Billing text must not be blank or contain controls",
  );
export const InvoiceBillingAddressSchema = z.strictObject({
  line1: PartyTextSchema,
  line2: PartyTextSchema.nullable().optional(),
  city: PartyTextSchema,
  region: PartyTextSchema.nullable().optional(),
  postalCode: PartyTextSchema.nullable().optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
});
export type InvoiceBillingAddress = z.infer<typeof InvoiceBillingAddressSchema>;
export const InvoicePartySchema = z.strictObject({
  name: CatalogueNameSchema,
  email: EmailSchema.nullable().optional(),
  phone: PhoneSchema.nullable().optional(),
  taxId: PartyTextSchema.nullable().optional(),
  registrationNumber: PartyTextSchema.nullable().optional(),
  address: InvoiceBillingAddressSchema.nullable().optional(),
});
export type InvoiceParty = z.infer<typeof InvoicePartySchema>;

/** Plaintext is validated here, then encrypted by the API as one issuer/recipient snapshot. */
export const InvoiceBillingDetailsSchema = z.strictObject({
  issuer: InvoicePartySchema,
  recipient: InvoicePartySchema,
});
export type InvoiceBillingDetails = z.infer<typeof InvoiceBillingDetailsSchema>;

export const InvoiceSchema = z
  .strictObject({
    id: UuidSchema,
    merchantId: UuidSchema,
    mode: EnvironmentModeSchema,
    customerId: UuidSchema,
    currency: CurrencySchema,
    number: InvoiceNumberSchema.nullable(),
    status: InvoiceStatusSchema,
    subtotalMinor: BillingMinorAmountSchema,
    discountMinor: BillingMinorAmountSchema,
    taxMinor: BillingMinorAmountSchema,
    totalMinor: BillingMinorAmountSchema,
    periodStart: TimestampSchema.nullable(),
    periodEnd: TimestampSchema.nullable(),
    dueAt: TimestampSchema.nullable(),
    issuedAt: TimestampSchema.nullable(),
    paidAt: TimestampSchema.nullable(),
    voidedAt: TimestampSchema.nullable(),
    subscriptionId: UuidSchema.nullable(),
    subscriptionPriceId: UuidSchema.nullable(),
    subscriptionQuantity: BillingQuantitySchema.nullable(),
    metadata: InvoiceMetadataSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine((value) => {
    const amounts = [value.subtotalMinor, value.discountMinor, value.taxMinor, value.totalMinor];
    if (!amounts.every((amount) => /^(0|[1-9][0-9]{0,18})$/.test(amount))) return false;
    return (
      BigInt(value.discountMinor) <= BigInt(value.subtotalMinor) &&
      BigInt(value.subtotalMinor) - BigInt(value.discountMinor) + BigInt(value.taxMinor) ===
        BigInt(value.totalMinor)
    );
  }, "Invoice total must match its subtotal, discount and tax")
  .refine((value) => {
    if (value.periodStart === null && value.periodEnd === null) return true;
    return (
      value.periodStart !== null &&
      value.periodEnd !== null &&
      Date.parse(value.periodEnd) > Date.parse(value.periodStart)
    );
  }, "Invoice period must contain an ordered start/end pair")
  .refine((value) => {
    if (value.subscriptionId === null)
      return value.subscriptionPriceId === null && value.subscriptionQuantity === null;
    return (
      value.subscriptionPriceId !== null &&
      value.subscriptionQuantity !== null &&
      value.periodStart !== null &&
      value.periodEnd !== null
    );
  }, "Subscription invoice source must contain its original price, quantity and period")
  .refine((value) => {
    if (value.issuedAt !== null && value.number === null) return false;
    if (value.status === "draft")
      return value.issuedAt === null && value.paidAt === null && value.voidedAt === null;
    if (value.status === "paid")
      return value.issuedAt !== null && value.paidAt !== null && value.voidedAt === null;
    if (value.status === "void") return value.paidAt === null && value.voidedAt !== null;
    return value.issuedAt !== null && value.paidAt === null && value.voidedAt === null;
  }, "Invoice timestamps must match its status");
export type Invoice = z.infer<typeof InvoiceSchema>;

export const InvoiceDetailsSchema = InvoiceSchema.safeExtend({
  billingDetails: InvoiceBillingDetailsSchema.nullable(),
}).refine(
  (value) => value.issuedAt === null || value.billingDetails !== null,
  "Issued invoice details require their billing snapshot",
);
export type InvoiceDetails = z.infer<typeof InvoiceDetailsSchema>;

export const InvoiceItemSchema = z.strictObject({
  id: UuidSchema,
  invoiceId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  currency: CurrencySchema,
  priceId: UuidSchema.nullable(),
  position: BillingQuantitySchema,
  description: InvoiceItemDescriptionSchema,
  quantity: BillingQuantitySchema,
  unitAmountMinor: BillingMinorAmountSchema,
  lineAmountMinor: BillingMinorAmountSchema,
  createdAt: TimestampSchema,
});
export type InvoiceItem = z.infer<typeof InvoiceItemSchema>;

export const InvoicePaymentSchema = z.strictObject({
  id: UuidSchema,
  invoiceId: UuidSchema,
  paymentId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  currency: CurrencySchema,
  amountMinor: BillingMinorAmountSchema.refine(
    (value) => value !== "0",
    "Invoice captures must be positive",
  ),
  createdAt: TimestampSchema,
});
export type InvoicePayment = z.infer<typeof InvoicePaymentSchema>;

/** Aggregated capture totals may exceed one BIGINT when an invoice is overpaid. */
export const InvoiceBalanceSchema = z.strictObject({
  totalMinor: BillingMinorAmountSchema,
  capturedMinor: MinorAmountSchema,
  remainingMinor: BillingMinorAmountSchema,
  overpaidMinor: MinorAmountSchema,
});
export type InvoiceBalance = z.infer<typeof InvoiceBalanceSchema>;

export type InvoiceMetadata = z.infer<typeof InvoiceMetadataSchema>;
export type InvoiceNumber = z.infer<typeof InvoiceNumberSchema>;
export type InvoiceItemDescription = z.infer<typeof InvoiceItemDescriptionSchema>;
