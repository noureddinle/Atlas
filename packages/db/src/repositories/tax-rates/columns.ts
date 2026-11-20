import type { Database } from "../../client/types.js";

export const taxRateColumns = [
  "id",
  "merchant_id",
  "mode",
  "display_name",
  "description",
  "percentage",
  "inclusive",
  "country",
  "active",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["tax_rates"])[];
