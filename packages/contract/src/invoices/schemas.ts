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
import { MerchantTaxProfileSchema, MerchantVatStatusSchema } from "../merchants/schemas.js";
import {
  TaxCalculationSchema,
  TaxLineSnapshotSchema,
  TaxRatePercentageSchema,
} from "../tax-rates/schemas.js";

export const InvoiceStatusSchema = z.enum(["draft", "open", "paid", "void", "uncollectible"]);
export const InvoiceTaxCalculationSchema = TaxCalculationSchema;
export type InvoiceTaxCalculation = z.infer<typeof InvoiceTaxCalculationSchema>;

export const InvoiceIssuerVatStatusSchema = MerchantVatStatusSchema.exclude(["unknown"]);
export type InvoiceIssuerVatStatus = z.infer<typeof InvoiceIssuerVatStatusSchema>;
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
  country: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/),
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

/** Optional for historical manual invoices; mandatory on issued rate-based details. */
export const InvoiceIssuerSchema = InvoicePartySchema.safeExtend({
  ice: PartyTextSchema.max(32).nullable().optional(),
  taxProfile: MerchantTaxProfileSchema.optional(),
});
export type InvoiceIssuer = z.infer<typeof InvoiceIssuerSchema>;

/** Plaintext is validated here, then encrypted by the API as one issuer/recipient snapshot. */
export const InvoiceBillingDetailsSchema = z.strictObject({
  issuer: InvoiceIssuerSchema,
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
    taxCalculation: InvoiceTaxCalculationSchema,
    defaultTaxRateId: UuidSchema.nullable(),
    issuerVatStatus: InvoiceIssuerVatStatusSchema.nullable(),
    inclusiveTaxMinor: BillingMinorAmountSchema,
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
    const amounts = [
      value.subtotalMinor,
      value.discountMinor,
      value.taxMinor,
      value.inclusiveTaxMinor,
      value.totalMinor,
    ];
    if (!amounts.every((amount) => /^(0|[1-9][0-9]{0,18})$/.test(amount))) return false;

    const subtotal = BigInt(value.subtotalMinor);
    const discount = BigInt(value.discountMinor);
    const tax = BigInt(value.taxMinor);
    const inclusiveTax = BigInt(value.inclusiveTaxMinor);

    return (
      discount <= subtotal &&
      inclusiveTax <= tax &&
      subtotal - discount + tax - inclusiveTax === BigInt(value.totalMinor)
    );
  }, "Invoice total must match its subtotal, discount and inclusive/exclusive tax")
  .refine((value) => {
    if (value.taxCalculation === "manual") {
      return (
        value.defaultTaxRateId === null &&
        value.issuerVatStatus === null &&
        value.inclusiveTaxMinor === "0"
      );
    }

    if (value.issuedAt !== null && value.issuerVatStatus === null) return false;

    return (
      value.issuerVatStatus === "registered" ||
      (value.defaultTaxRateId === null && value.taxMinor === "0" && value.inclusiveTaxMinor === "0")
    );
  }, "Invoice tax fields must match its calculation mode and issuer VAT status")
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
})
  .refine(
    (value) => value.issuedAt === null || value.billingDetails !== null,
    "Issued invoice details require their billing snapshot",
  )
  .superRefine((value, ctx) => {
    if (value.taxCalculation !== "rates" || value.issuedAt === null) return;
    const profile = value.billingDetails?.issuer.taxProfile;
    if (profile === undefined || profile.vatStatus !== value.issuerVatStatus) {
      ctx.addIssue({
        code: "custom",
        path: ["billingDetails", "issuer", "taxProfile"],
        message: "Issued rate-based invoices require their matching issuer fiscal snapshot",
      });
    }
  });
export type InvoiceDetails = z.infer<typeof InvoiceDetailsSchema>;

export const InvoiceItemTaxSchema = TaxLineSnapshotSchema.safeExtend({
  invoiceItemId: UuidSchema,
  invoiceId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  currency: CurrencySchema,
  createdAt: TimestampSchema,
});
export type InvoiceItemTax = z.infer<typeof InvoiceItemTaxSchema>;

export const InvoiceItemSchema = z
  .strictObject({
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
    discountMinor: BillingMinorAmountSchema,
    taxRateOverride: z.boolean(),
    taxRateId: UuidSchema.nullable(),
    tax: InvoiceItemTaxSchema.nullable(),
    createdAt: TimestampSchema,
  })
  .superRefine((value, ctx) => {
    const amounts = [
      value.lineAmountMinor,
      value.discountMinor,
      ...(value.tax === null ? [] : [value.tax.taxableAmountMinor, value.tax.amountMinor]),
    ];
    if (!amounts.every((amount) => /^(0|[1-9][0-9]{0,18})$/.test(amount))) return;

    const lineAmount = BigInt(value.lineAmountMinor);
    const discount = BigInt(value.discountMinor);

    if (
      Number.isInteger(value.quantity) &&
      /^(0|[1-9][0-9]{0,18})$/.test(value.unitAmountMinor) &&
      BigInt(value.unitAmountMinor) * BigInt(value.quantity) !== lineAmount
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["lineAmountMinor"],
        message: "Line amount must equal quantity multiplied by the unit amount",
      });
    }

    if (discount > lineAmount) {
      ctx.addIssue({
        code: "custom",
        path: ["discountMinor"],
        message: "Line discount must not exceed its amount",
      });
    }

    if (!value.taxRateOverride && value.taxRateId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["taxRateId"],
        message: "Inherited taxation must not specify an override rate",
      });
    }

    if (
      value.taxRateOverride &&
      (value.taxRateId === null
        ? value.tax !== null
        : value.tax === null || value.tax.taxRateId !== value.taxRateId)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["tax"],
        message: "Tax snapshot must match the explicit line tax selection",
      });
    }

    if (value.tax === null) return;

    const tax = value.tax;

    if (
      tax.invoiceItemId !== value.id ||
      tax.invoiceId !== value.invoiceId ||
      tax.merchantId !== value.merchantId ||
      tax.mode !== value.mode ||
      tax.currency !== value.currency
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["tax"],
        message: "Tax snapshot must belong to this invoice item and scope",
      });
    }

    const expectedBase = lineAmount - discount - (tax.inclusive ? BigInt(tax.amountMinor) : 0n);

    if (BigInt(tax.taxableAmountMinor) !== expectedBase) {
      ctx.addIssue({
        code: "custom",
        path: ["tax", "taxableAmountMinor"],
        message: "Taxable base must match the discounted line excluding included tax",
      });
    }

    if (TaxRatePercentageSchema.safeParse(tax.percentage).success && discount <= lineAmount) {
      const [whole, fraction = ""] = tax.percentage.split(".");
      const basisPoints = BigInt(whole ?? "0") * 100n + BigInt(fraction.padEnd(2, "0"));
      const denominator = tax.inclusive ? 10000n + basisPoints : 10000n;
      const expectedTax =
        (2n * (lineAmount - discount) * basisPoints + denominator) / (2n * denominator);
      if (BigInt(tax.amountMinor) !== expectedTax) {
        ctx.addIssue({
          code: "custom",
          path: ["tax", "amountMinor"],
          message: "Tax must equal the line's exact half-up calculation",
        });
      }
    }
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
