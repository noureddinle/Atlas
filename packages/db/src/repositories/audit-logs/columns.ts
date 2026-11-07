import type { Database } from "../../client/types.js";

export const auditLogColumns = [
  "id",
  "merchant_id",
  "actor",
  "action",
  "target",
  "ip",
  "data",
  "created_at",
] as const satisfies readonly (keyof Database["audit_logs"])[];
