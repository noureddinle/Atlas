import type { Database } from "../../../client/types.js";

export const verificationCaseColumns = [
  "id",
  "sequence_number",
  "merchant_id",
  "provider_environment",
  "subject_user_id",
  "provider_status",
  "link_request_id",
  "link_completed_request_id",
  "kind",
  "provider_code",
  "status",
  "version",
  "dispatch_started_at",
  "submitted_at",
  "last_synced_at",
  "hosted_url_expires_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["verification_cases"])[];
