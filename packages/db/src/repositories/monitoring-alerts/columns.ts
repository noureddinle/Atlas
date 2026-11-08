import type { Database } from "../../client/types.js";

export const monitoringAlertColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "rule_code",
  "severity",
  "status",
  "ledger_transaction_id",
  "payment_id",
  "payout_id",
  "details",
  "reviewed_by",
  "reviewed_at",
  "created_at",
] as const satisfies readonly (keyof Database["monitoring_alerts"])[];
