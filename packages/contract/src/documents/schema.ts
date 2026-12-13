import { z } from "zod";
import { BillingMinorAmountSchema, CalendarDateSchema, CurrencySchema } from "../common/index.js";

const InvoiceTextSchema = z.string().trim().min(1).max(256);

const InvoiceEvidenceSchema = z.strictObject({
  page: z.int().positive(),
  excerpt: z.string().trim().min(1).max(500),
});

function extractedField<Value extends z.ZodType>(value: Value) {
  return z
    .strictObject({
      value,
      evidence: z.array(InvoiceEvidenceSchema).min(1).max(3),
    })
    .nullable();
}

export const SupplierInvoiceExtractionSchema = z
  .strictObject({
    version: z.literal(1),
    supplierName: extractedField(InvoiceTextSchema),
    invoiceNumber: extractedField(InvoiceTextSchema),
    issuedOn: extractedField(CalendarDateSchema),
    dueOn: extractedField(CalendarDateSchema),
    currency: extractedField(CurrencySchema),
    subtotalMinor: extractedField(BillingMinorAmountSchema),
    taxMinor: extractedField(BillingMinorAmountSchema),
    totalMinor: extractedField(BillingMinorAmountSchema),
    amountDueMinor: extractedField(BillingMinorAmountSchema),
  })
  .refine(
    ({ currency, subtotalMinor, taxMinor, totalMinor, amountDueMinor }) =>
      currency !== null ||
      [subtotalMinor, taxMinor, totalMinor, amountDueMinor].every((field) => field === null),
    { path: ["currency"], message: "Include evidence of MAD before returning amounts." },
  );

export type SupplierInvoiceExtraction = z.infer<typeof SupplierInvoiceExtractionSchema>;
