import { type Invoice as InvoiceDto, InvoiceSchema } from "@atlas/contract";
import type { Invoice } from "@atlas/db";

export function toInvoiceDto(invoice: Invoice): InvoiceDto {
  if (invoice.total_minor === null) throw new Error("Invoice total is missing.");
  return InvoiceSchema.parse({
    id: invoice.id,
    merchantId: invoice.merchant_id,
    customerId: invoice.customer_id,
    currency: invoice.currency,
    number: invoice.number,
    status: invoice.status,
    taxCalculation: invoice.tax_calculation,
    defaultTaxRateId: invoice.default_tax_rate_id,
    issuerVatStatus: invoice.issuer_vat_status,
    subtotalMinor: invoice.subtotal_minor.toString(),
    discountMinor: invoice.discount_minor.toString(),
    taxMinor: invoice.tax_minor.toString(),
    inclusiveTaxMinor: invoice.inclusive_tax_minor.toString(),
    totalMinor: invoice.total_minor.toString(),
    periodStart: invoice.period_start?.toISOString() ?? null,
    periodEnd: invoice.period_end?.toISOString() ?? null,
    dueAt: invoice.due_at?.toISOString() ?? null,
    issuedAt: invoice.issued_at?.toISOString() ?? null,
    paidAt: invoice.paid_at?.toISOString() ?? null,
    voidedAt: invoice.voided_at?.toISOString() ?? null,
    subscriptionId: invoice.subscription_id,
    subscriptionPriceId: invoice.subscription_price_id,
    subscriptionQuantity: invoice.subscription_quantity,
    metadata: invoice.metadata,
    createdAt: invoice.created_at.toISOString(),
    updatedAt: invoice.updated_at.toISOString(),
  });
}
