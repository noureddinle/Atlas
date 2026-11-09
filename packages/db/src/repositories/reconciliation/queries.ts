import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import { reconciliationSelection } from "./columns.js";
import type {
  ListReconciliationRunsInput,
  ReconciliationPage,
  ReconciliationRequestKey,
  ReconciliationRun,
  ReconciliationScope,
  ReconciliationTarget,
} from "./types.js";
import { normalizeReconciliationReference, normalizeReconciliationScope } from "./validation.js";

function scopedRuns(db: Kysely<Database>, input: ReconciliationScope) {
  const scope = normalizeReconciliationScope(input);
  return db
    .selectFrom("reconciliation_runs")
    .select(reconciliationSelection)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency);
}
export function findReconciliationRunById(
  db: Kysely<Database>,
  input: ReconciliationTarget,
): Promise<ReconciliationRun | undefined> {
  return scopedRuns(db, input)
    .where("id", "=", normalizeLedgerUuid(input.run_id))
    .executeTakeFirst();
}
export function findReconciliationRunByKey(
  db: Kysely<Database>,
  input: ReconciliationRequestKey,
): Promise<ReconciliationRun | undefined> {
  return scopedRuns(db, input)
    .where("run_key", "=", normalizeReconciliationReference(input.run_key))
    .executeTakeFirst();
}
export async function listReconciliationRuns(
  db: Kysely<Database>,
  input: ListReconciliationRunsInput,
): Promise<ReconciliationPage> {
  const scope = normalizeReconciliationScope(input);
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Reconciliation page limit must be between 1 and 100");
  let query = scopedRuns(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_run_id !== undefined)
    query = query.where(sql<boolean>`(reconciliation_runs.created_at, reconciliation_runs.id) < (
    SELECT cursor.created_at, cursor.id FROM public.reconciliation_runs cursor WHERE cursor.id = ${normalizeLedgerUuid(input.after_run_id)}::uuid
      AND cursor.payment_provider_id = ${scope.payment_provider_id} AND cursor.mode = ${scope.mode}::public.env_mode AND cursor.currency = ${scope.currency})`);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
