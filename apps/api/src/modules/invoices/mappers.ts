import type {
  InvoiceBalance as InvoiceBalanceDto,
  InvoiceBillingDetails,
  InvoiceDetails as InvoiceDetailsDto,
  Invoice as InvoiceDto,
  InvoiceItem as InvoiceItemDto,
  InvoicePayment as InvoicePaymentDto,
} from "@software/contract";
import {
  InvoiceBalanceSchema,
  InvoiceDetailsSchema,
  InvoiceItemSchema,
  InvoicePaymentSchema,
  InvoiceSchema,
} from "@software/contract";
import type {
  Invoice,
  InvoiceBalance,
  InvoiceItemWithTax,
  InvoicePayment,
  InvoicePrivate,
} from "@software/db";

export function toInvoiceDto(invoice: Invoice): InvoiceDto {
  if (invoice.total_minor === null) {
    throw new Error("Invoice total is missing.");
  }

  return InvoiceSchema.parse({
    id: invoice.id,
    merchantId: invoice.merchant_id,
    mode: invoice.mode,
    customerId: invoice.customer_id,
    currency: invoice.currency,
    number: invoice.number,
    status: invoice.status,
    taxCalculation: invoice.tax_calculation,
    defaultTaxRateId: invoice.default_tax_rate_id,
    issuerVatStatus: invoice.issuer_vat_status,
    inclusiveTaxMinor: invoice.inclusive_tax_minor.toString(),
    subtotalMinor: invoice.subtotal_minor.toString(),
    discountMinor: invoice.discount_minor.toString(),
    taxMinor: invoice.tax_minor.toString(),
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

export function toInvoiceDetailsDto(
  invoice: InvoicePrivate,
  billingDetails: InvoiceBillingDetails | null,
): InvoiceDetailsDto {
  return InvoiceDetailsSchema.parse({
    ...toInvoiceDto(invoice),
    billingDetails,
  });
}

export function toInvoiceItemDto(item: InvoiceItemWithTax): InvoiceItemDto {
  if (item.line_amount_minor === null) {
    throw new Error("Invoice line amount is missing.");
  }

  return InvoiceItemSchema.parse({
    id: item.id,
    invoiceId: item.invoice_id,
    merchantId: item.merchant_id,
    mode: item.mode,
    currency: item.currency,
    priceId: item.price_id,
    position: item.position,
    description: item.description,
    quantity: item.quantity,
    unitAmountMinor: item.unit_amount_minor.toString(),
    lineAmountMinor: item.line_amount_minor.toString(),
    discountMinor: item.discount_minor.toString(),
    taxRateOverride: item.tax_rate_override,
    taxRateId: item.tax_rate_id,
    tax:
      item.tax === null
        ? null
        : {
            invoiceItemId: item.tax.invoice_item_id,
            invoiceId: item.tax.invoice_id,
            merchantId: item.tax.merchant_id,
            mode: item.tax.mode,
            currency: item.tax.currency,
            taxRateId: item.tax.tax_rate_id,
            displayName: item.tax.display_name,
            country: item.tax.country,
            percentage: item.tax.percentage.replace(/(\.\d{2})0+$/, "$1"),
            inclusive: item.tax.inclusive,
            taxableAmountMinor: item.tax.taxable_amount_minor.toString(),
            amountMinor: item.tax.amount_minor.toString(),
            createdAt: item.tax.created_at.toISOString(),
          },
    createdAt: item.created_at.toISOString(),
  });
}

export function toInvoicePaymentDto(payment: InvoicePayment): InvoicePaymentDto {
  return InvoicePaymentSchema.parse({
    id: payment.id,
    invoiceId: payment.invoice_id,
    paymentId: payment.payment_id,
    merchantId: payment.merchant_id,
    mode: payment.mode,
    currency: payment.currency,
    amountMinor: payment.amount_minor.toString(),
    createdAt: payment.created_at.toISOString(),
  });
}

export function toInvoiceBalanceDto(balance: InvoiceBalance): InvoiceBalanceDto {
  return InvoiceBalanceSchema.parse({
    totalMinor: balance.total_minor.toString(),
    capturedMinor: balance.captured_minor.toString(),
    remainingMinor: balance.remaining_minor.toString(),
    overpaidMinor: balance.overpaid_minor.toString(),
  });
}
