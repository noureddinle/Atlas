import type { Database } from "../../client/types.js";

export const subscriptionColumns = [
  "id",
  "merchant_id",
  "mode",
  "customer_id",
  "price_id",
  "currency",
  "tax_calculation",
  "default_tax_rate_id",
  "quantity",
  "status",
  "billing_anchor_at",
  "current_period_start",
  "current_period_end",
  "next_invoice_at",
  "cancel_at_period_end",
  "canceled_at",
  "metadata",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["subscriptions"])[];
