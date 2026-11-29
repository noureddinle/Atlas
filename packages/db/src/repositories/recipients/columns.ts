import type { Database } from "../../client/types.js";

// Recipients are stored in the private accounts table (legacy destination name).
export const recipientColumns = [
  "id",
  "merchant_id",
  "display_name",
  "holder_name",
  "bank_name",
  "rib_last4",
  "recipient_status",
  "recipient_confirmed_at",
  "recipient_confirmed_by",
  "disabled_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["accounts"])[];
