import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { MAX_LEDGER_AMOUNT } from "../ledger/validation.js";
import { reconciliationSelection } from "./columns.js";
import { ReconciliationConflictError, ReconciliationError } from "./errors.js";
import { findReconciliationRunById } from "./queries.js";
import { readReconciliationSnapshot } from "./snapshot.js";
import type { ReconciliationResult, RecordReconciliationInput } from "./types.js";
import { prepareReconciliation } from "./validation.js";

// Trusted platform worker operation. Call in a short READ COMMITTED transaction
// dedicated to reconciliation; fetch/verify payment provider statements before beginning.
export async function recordReconciliationRun(
  trx: Transaction<Database>,
  input: RecordReconciliationInput,
): Promise<ReconciliationResult> {
  const intent = prepareReconciliation(input);
  const isolation = await sql<{
    level: string;
  }>`SELECT current_setting('transaction_isolation') AS level`.execute(trx);
  if (isolation.rows[0]?.level !== "read committed")
    throw new RangeError("Reconciliation requires a fresh READ COMMITTED transaction");
  // One run at a time for this payment provider. SHARE keeps identity valid while the
  // advisory lock serializes idempotency without an payment provider-row lock upgrade.
  await sql`SELECT pg_advisory_xact_lock(7315, ${intent.payment_provider_id}::integer)`.execute(
    trx,
  );
  const paymentProvider = await trx
    .selectFrom("payment_providers")
    .select("id")
    .where("id", "=", intent.payment_provider_id)
    .forShare()
    .executeTakeFirst();
  if (!paymentProvider) throw new ReconciliationError("payment_provider_not_found");
  const previous = await trx
    .selectFrom("reconciliation_runs")
    .select(["id", "request_hash"])
    .where("payment_provider_id", "=", intent.payment_provider_id)
    .where("mode", "=", intent.mode)
    .where("currency", "=", intent.currency)
    .where("run_key", "=", intent.run_key)
    .executeTakeFirst();
  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new ReconciliationConflictError();
    const run = await findReconciliationRunById(trx, { ...intent, run_id: previous.id });
    if (!run) throw new ReconciliationConflictError();
    return { run, replayed: true };
  }
  const snapshot = await readReconciliationSnapshot(trx, intent, intent.statement_as_of);
  if (intent.statement_as_of.getTime() > snapshot.snapshot_at.getTime())
    throw new ReconciliationError("future_cutoff");
  function amount(value: string): bigint {
    const n = BigInt(value);
    if (n < 0n) throw new ReconciliationError("invalid_journal_balance");
    if (n > MAX_LEDGER_AMOUNT) throw new ReconciliationError("amount_range_exceeded");
    return n;
  }
  const run = await trx
    .insertInto("reconciliation_runs")
    .values({
      payment_provider_id: intent.payment_provider_id,
      mode: intent.mode,
      currency: intent.currency,
      run_date: intent.statement_as_of.toISOString().slice(0, 10),
      run_key: intent.run_key,
      request_hash: intent.request_hash,
      statement_reference: intent.statement_reference,
      statement_as_of: intent.statement_as_of,
      snapshot_at: snapshot.snapshot_at,
      provider_reported_minor: intent.provider_reported_minor,
      ledger_liabilities_minor: amount(snapshot.liabilities_minor),
      ledger_safeguard_minor: amount(snapshot.safeguard_minor),
      ledger_receivable_minor: amount(snapshot.receivable_minor),
      cache_issue_count: amount(snapshot.cache_issue_count),
      configuration_issue_count: amount(snapshot.configuration_issue_count),
      unallocated_asset_minor: amount(snapshot.unallocated_asset_minor),
      unallocated_liabilities_minor: amount(snapshot.unallocated_liabilities_minor),
      journal_entry_count: amount(snapshot.journal_entry_count),
      high_water_entry_id: amount(snapshot.high_water_entry_id),
      report: {},
    })
    .returning(reconciliationSelection)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: null,
    actor: intent.actor,
    action: "reconciliation.recorded",
    target: { kind: "reconciliation_run", id: run.id },
    metadata: {
      mode: intent.mode,
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    },
  });
  return { run, replayed: false };
}
