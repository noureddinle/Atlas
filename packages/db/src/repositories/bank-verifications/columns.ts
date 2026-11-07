import type { Database } from "../../client/types.js";

export const bankVerificationColumns = [
  "id",
  "bank_account_id",
  "merchant_id",
  "acquirer_id",
  "mode",
  "method",
  "provider_reference",
  "status",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["bank_account_verifications"])[];
