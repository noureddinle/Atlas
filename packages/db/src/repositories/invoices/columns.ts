import type { Database } from "../../client/types.js";

export const invoiceColumns = [
  "id",
  "merchant_id",
  "mode",
  "customer_id",
  "currency",
  "number",
  "status",
  "tax_calculation",
  "default_tax_rate_id",
  "issuer_vat_status",
  "subtotal_minor",
  "discount_minor",
  "tax_minor",
  "inclusive_tax_minor",
  "total_minor",
  "period_start",
  "period_end",
  "due_at",
  "issued_at",
  "paid_at",
  "voided_at",
  "subscription_id",
  "subscription_price_id",
  "subscription_quantity",
  "metadata",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["invoices"])[];

export const invoicePrivateColumns = [
  ...invoiceColumns,
  "billing_details_encrypted",
] as const satisfies readonly (keyof Database["invoices"])[];

export const invoiceItemColumns = [
  "id",
  "invoice_id",
  "merchant_id",
  "mode",
  "currency",
  "price_id",
  "position",
  "description",
  "quantity",
  "unit_amount_minor",
  "line_amount_minor",
  "discount_minor",
  "tax_rate_override",
  "tax_rate_id",
  "created_at",
] as const satisfies readonly (keyof Database["invoice_items"])[];

export const invoiceItemTaxColumns = [
  "invoice_item_id",
  "invoice_id",
  "merchant_id",
  "mode",
  "currency",
  "tax_rate_id",
  "display_name",
  "country",
  "percentage",
  "inclusive",
  "taxable_amount_minor",
  "amount_minor",
  "created_at",
] as const satisfies readonly (keyof Database["invoice_item_taxes"])[];

export const invoicePaymentColumns = [
  "id",
  "invoice_id",
  "payment_id",
  "merchant_id",
  "mode",
  "currency",
  "amount_minor",
  "created_at",
] as const satisfies readonly (keyof Database["invoice_payments"])[];
