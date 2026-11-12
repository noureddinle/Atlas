import type { Database } from "../../client/types.js";

export const planColumns = [
  "id",
  "product_id",
  "merchant_id",
  "mode",
  "name",
  "description",
  "active",
  "metadata",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["plans"])[];
