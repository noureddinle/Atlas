import type { Database } from "../../../client/types.js";

export const recipientVerificationColumns = [
  "id",
  "recipient_id",
  "merchant_id",
  "payment_provider_id",
  "provider_account_id",
  "method",
  "provider_reference",
  "status",
  "dispatch_started_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["recipient_verifications"])[];
