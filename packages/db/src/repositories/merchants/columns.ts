import type { Database } from "../../client/types.js";

export const merchantColumns = [
  "id",
  "type",
  "status",
  "legal_name",
  "display_name",
  "ice",
  "rc_number",
  "ae_number",
  "activity",
  "city",
  "logo_url",
  "approved_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["merchants"])[];

export const qualifiedMerchantColumns = merchantColumns.map(
  (column) => `merchants.${column}` as const,
);
