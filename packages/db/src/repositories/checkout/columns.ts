import type { Database } from "../../client/types.js";

export const checkoutSessionColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "status",
  "payment_link_id",
  "payment_id",
  "invoice_id",
  "customer_id",
  "amount_minor",
  "tax_calculation",
  "default_tax_rate_id",
  "issuer_vat_status",
  "subtotal_minor",
  "discount_minor",
  "tax_minor",
  "inclusive_tax_minor",
  "currency",
  "locale",
  "success_url",
  "cancel_url",
  "branding",
  "metadata",
  "expires_at",
  "completed_at",
  "created_at",
  // Callers encrypt/decrypt this row's payment redirect with this version.
] as const satisfies readonly (keyof Database["checkout_sessions"])[];

export const checkoutContactColumns = [
  "customer_email",
  "customer_phone",
  "customer_name",
] as const satisfies readonly (keyof Database["checkout_sessions"])[];

export const checkoutLineItemColumns = [
  "id",
  "checkout_session_id",
  "merchant_id",
  "currency",
  "name",
  "quantity",
  "unit_amount_minor",
  "line_amount_minor",
  "discount_minor",
  "tax_rate_override",
  "tax_rate_id",
  "image_url",
] as const satisfies readonly (keyof Database["checkout_line_items"])[];

export const checkoutLineItemTaxColumns = [
  "checkout_line_item_id",
  "checkout_session_id",
  "merchant_id",
  "currency",
  "tax_rate_id",
  "display_name",
  "country",
  "percentage",
  "inclusive",
  "taxable_amount_minor",
  "amount_minor",
  "created_at",
] as const satisfies readonly (keyof Database["checkout_line_item_taxes"])[];
