import { InvoiceResponseSchema } from "@software/contract";
import { z } from "zod";

/** Upgrade only pre-VAT stored mutation responses; public response validation stays strict. */
export const InvoiceMutationResponseSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || !("invoice" in value)) return value;
  const invoice = value.invoice;
  if (typeof invoice !== "object" || invoice === null || Array.isArray(invoice)) return value;
  if (
    ["taxCalculation", "defaultTaxRateId", "issuerVatStatus", "inclusiveTaxMinor"].some(
      (field) => field in invoice,
    )
  )
    return value;
  return {
    ...value,
    invoice: {
      ...invoice,
      taxCalculation: "manual",
      defaultTaxRateId: null,
      issuerVatStatus: null,
      inclusiveTaxMinor: "0",
    },
  };
}, InvoiceResponseSchema);
