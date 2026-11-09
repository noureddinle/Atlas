import type { Database } from "../../../client/types.js";

export const bankVerificationColumns = [
  "id",
  "bank_account_id",
  "merchant_id",
  "payment_provider_id",
  "merchant_payment_provider_account_id",
  "mode",
  "method",
  "provider_reference",
  "status",
  "dispatch_started_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["bank_account_verifications"])[];
