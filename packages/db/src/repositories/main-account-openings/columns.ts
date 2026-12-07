import type { Database } from "../../client/types.js";

export const mainAccountOpeningColumns = [
  "id",
  "merchant_id",
  "application_id",
  "payment_provider_id",
  "limit_profile_id",
  "currency",
  "status",
  "wallet_id",
  "provider_account_reference",
  "rib_last4",
  "opening_started_at",
  "activated_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["main_account_openings"])[];
