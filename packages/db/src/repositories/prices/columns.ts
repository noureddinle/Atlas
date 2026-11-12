import type { Database } from "../../client/types.js";

export const priceColumns = [
  "id",
  "product_id",
  "plan_id",
  "merchant_id",
  "mode",
  "currency",
  "unit_amount_minor",
  "pricing_type",
  "billing_interval",
  "interval_count",
  "active",
  "metadata",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["product_prices"])[];
