import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { reconciliationColumns } from "./columns.js";
export type ReconciliationRun = Pick<
  Selectable<Database["reconciliation_runs"]>,
  (typeof reconciliationColumns)[number]
> & { run_date: string };
export interface ReconciliationScope {
  payment_provider_id: number;
  mode: "test" | "live";
  currency: string;
}
export interface RecordReconciliationInput extends ReconciliationScope {
  run_key: string;
  statement_reference: string;
  statement_as_of: Date;
  provider_reported_minor: bigint;
  actor: AuditActor;
  request_id?: string;
}
export interface ReconciliationResult {
  run: ReconciliationRun;
  replayed: boolean;
}
export interface ReconciliationTarget extends ReconciliationScope {
  run_id: string;
}
export interface ReconciliationRequestKey extends ReconciliationScope {
  run_key: string;
}
export interface ListReconciliationRunsInput extends ReconciliationScope {
  limit?: number;
  after_run_id?: string;
}
export interface ReconciliationPage {
  items: ReconciliationRun[];
  next_cursor: string | null;
}
export interface LedgerReconciliationSnapshot {
  snapshot_at: Date;
  liabilities_minor: string;
  safeguard_minor: string;
  receivable_minor: string;
  cache_issue_count: string;
  configuration_issue_count: string;
  unallocated_asset_minor: string;
  unallocated_liabilities_minor: string;
  journal_entry_count: string;
  high_water_entry_id: string;
}
