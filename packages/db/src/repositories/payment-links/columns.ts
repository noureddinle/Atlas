import type { Database } from "../../client/types.js";

export const paymentLinkColumns = [
  "id",
  "merchant_id",
  "mode",
  "slug",
  "title",
  "amount_minor",
  "tax_calculation",
  "default_tax_rate_id",
  "currency",
  "active",
  "expires_at",
  "created_at",
] as const satisfies readonly (keyof Database["payment_links"])[];

export const qualifiedPaymentLinkColumns = paymentLinkColumns.map(
  (column) => `payment_links.${column}` as const,
);
