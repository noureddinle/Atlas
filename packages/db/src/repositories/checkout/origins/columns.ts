import type { Database } from "../../../client/types.js";

export const checkoutOriginColumns = [
  "id",
  "merchant_id",
  "mode",
  "origin",
  "active",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["checkout_origins"])[];
