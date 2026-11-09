import type { Database } from "../../../client/types.js";

export const verificationColumns = [
  "id",
  "merchant_id",
  "payment_provider_id",
  "mode",
  "method",
  "provider_reference",
  "status",
  "level",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["merchant_verifications"])[];
