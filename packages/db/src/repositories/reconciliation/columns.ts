import { sql } from "kysely";
import type { Database } from "../../client/types.js";
export const reconciliationColumns = [
  "id",
  "payment_provider_id",
  "mode",
  "currency",
  "statement_reference",
  "statement_as_of",
  "snapshot_at",
  "ledger_liabilities_minor",
  "ledger_safeguard_minor",
  "ledger_receivable_minor",
  "provider_reported_minor",
  "difference_minor",
  "status",
  "overall_status",
  "cache_issue_count",
  "configuration_issue_count",
  "unallocated_asset_minor",
  "unallocated_liabilities_minor",
  "journal_entry_count",
  "high_water_entry_id",
  "created_at",
] as const satisfies readonly (keyof Database["reconciliation_runs"])[];

// DATE values are calendar labels, not instants in the process timezone.
export const reconciliationSelection = [
  ...reconciliationColumns,
  sql<string>`to_char(run_date, 'YYYY-MM-DD')`.as("run_date"),
] as const;
