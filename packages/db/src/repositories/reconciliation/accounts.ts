import { createHash } from "node:crypto";
import type { Selectable } from "kysely";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findAccountRoute } from "../accounts/routes.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import type { AuditActor } from "../audit-logs/types.js";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { ReconciliationConflictError, ReconciliationError } from "./errors.js";
import { normalizeReconciliationReference } from "./validation.js";

export type AccountReconciliation = Selectable<Database["account_reconciliations"]>;

export interface RecordAccountReconciliationInput {
  merchant_id: string;
  /** Main (wallet) or pot account id. */
  account_id: string;
  payment_provider_id: number;
  currency: string;
  /** The partner account named by the authenticated statement. */
  provider_account_reference: string;
  run_key: string;
  statement_reference: string;
  statement_as_of: Date;
  provider_reported_minor: bigint;
  actor: AuditActor;
  request_id?: string;
}

export interface AccountReconciliationResult {
  reconciliation: AccountReconciliation;
  replayed: boolean;
}

function prepare(input: RecordAccountReconciliationInput) {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Reconciliation currency must contain three uppercase letters");
  if (!(input.statement_as_of instanceof Date) || !Number.isFinite(input.statement_as_of.getTime()))
    throw new RangeError("Statement cutoff must be a valid Date");
  if (
    typeof input.provider_reported_minor !== "bigint" ||
    input.provider_reported_minor < 0n ||
    input.provider_reported_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Partner balance must be nonnegative BIGINT minor units");

  const intent = {
    merchant_id: normalizeLedgerUuid(input.merchant_id),
    account_id: normalizeLedgerUuid(input.account_id),
    payment_provider_id: input.payment_provider_id,
    currency: input.currency,
    provider_account_reference: normalizeReconciliationReference(input.provider_account_reference),
    run_key: normalizeReconciliationReference(input.run_key),
    statement_reference: normalizeReconciliationReference(input.statement_reference),
    statement_as_of: new Date(input.statement_as_of.getTime()),
    provider_reported_minor: input.provider_reported_minor,
    actor: normalizeLedgerActor(input.actor),
    ...(input.request_id === undefined
      ? {}
      : { request_id: normalizeLedgerUuid(input.request_id) }),
  };

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: intent.merchant_id,
        account_id: intent.account_id,
        payment_provider_id: intent.payment_provider_id,
        currency: intent.currency,
        provider_account_reference: intent.provider_account_reference,
        statement_reference: intent.statement_reference,
        statement_as_of: intent.statement_as_of.toISOString(),
        provider_reported_minor: intent.provider_reported_minor.toString(),
      }),
    )
    .digest("hex");

  return { ...intent, request_hash: requestHash };
}

interface AccountSnapshot {
  snapshot_at: Date;
  ledger_balance_minor: string;
  in_flight_minor: string;
  high_water_entry_id: string;
}

/**
 * Records one Main or pot account's ledger position at the statement cutoff:
 * its own ledger balance plus holds for outgoing transfers and payouts it
 * funds that were reserved by the cutoff and not yet completed or released.
 * Call inside withReconciliationTransaction (fresh READ COMMITTED).
 */
export async function recordAccountReconciliation(
  trx: Transaction<Database>,
  input: RecordAccountReconciliationInput,
): Promise<AccountReconciliationResult> {
  const intent = prepare(input);
  const isolation = await sql<{
    level: string;
  }>`SELECT current_setting('transaction_isolation') AS level`.execute(trx);
  if (isolation.rows[0]?.level !== "read committed")
    throw new RangeError("Reconciliation requires a fresh READ COMMITTED transaction");

  await sql`SELECT pg_advisory_xact_lock(7316, hashtext(${intent.merchant_id}))`.execute(trx);

  const previous = await trx
    .selectFrom("account_reconciliations")
    .selectAll()
    .where("merchant_id", "=", intent.merchant_id)
    .where("run_key", "=", intent.run_key)
    .executeTakeFirst();

  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new ReconciliationConflictError();
    return { reconciliation: previous, replayed: true };
  }

  const route = await findAccountRoute(trx, intent);
  if (!route) throw new ReconciliationError("account_not_found");

  const wallet = await trx
    .selectFrom("wallets")
    .select(["id", "payment_provider_id", "currency"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("id", "=", route.wallet_id)
    .executeTakeFirst();

  if (
    !wallet ||
    wallet.payment_provider_id !== intent.payment_provider_id ||
    wallet.currency !== intent.currency
  ) {
    throw new ReconciliationError("account_not_found");
  }

  // The account's partner identity: the business relationship's Main account or the pot.
  const identity =
    route.pot_id === null
      ? await trx
          .selectFrom("business_accounts")
          .select("provider_account_reference as reference")
          .where("merchant_id", "=", intent.merchant_id)
          .where("wallet_id", "=", route.wallet_id)
          .where("status", "=", "active")
          .executeTakeFirst()
      : await trx
          .selectFrom("pots")
          .select("provider_pot_reference as reference")
          .where("merchant_id", "=", intent.merchant_id)
          .where("id", "=", route.pot_id)
          .executeTakeFirst();

  if (!identity?.reference) throw new ReconciliationError("account_reference_missing");
  if (identity.reference !== intent.provider_account_reference) {
    throw new ReconciliationError("account_reference_mismatch");
  }

  // A consistent ledger barrier, as for partner-wide reconciliation.
  await sql`LOCK TABLE public.ledger_transactions, public.ledger_entries IN SHARE MODE`.execute(
    trx,
  );

  const cutoff = intent.statement_as_of;
  const potId = route.pot_id;
  const result = await sql<AccountSnapshot>`
    WITH account AS (
      SELECT id FROM public.ledger_accounts
      WHERE ${potId}::uuid IS NULL
        AND wallet_id = ${route.wallet_id}::uuid
        AND type = 'merchant_available'
      UNION ALL
      SELECT ledger_account_id FROM public.pots
      WHERE id = ${potId}::uuid
    ), balance AS (
      SELECT
        COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount_minor ELSE -e.amount_minor END), 0) AS minor,
        COALESCE(MAX(e.id), 0) AS high_water
      FROM public.ledger_entries e
      JOIN public.ledger_transactions t ON t.id = e.transaction_id
      WHERE e.account_id IN (SELECT id FROM account) AND t.posted_at <= ${cutoff}
    ), holds AS (
      SELECT transfer.amount_minor::numeric AS minor,
        transfer.reservation_transaction_id AS reservation_id,
        transfer.completion_transaction_id AS completion_id
      FROM public.pot_transfers transfer
      WHERE transfer.merchant_id = ${intent.merchant_id}::uuid
        AND transfer.wallet_id = ${route.wallet_id}::uuid
        AND transfer.source_pot_id IS NOT DISTINCT FROM ${potId}::uuid
        AND transfer.reservation_transaction_id IS NOT NULL
      UNION ALL
      SELECT payout.amount_minor::numeric + payout.fee_minor::numeric,
        payout.reservation_transaction_id, payout.completion_transaction_id
      FROM public.payouts payout
      WHERE payout.merchant_id = ${intent.merchant_id}::uuid
        AND payout.wallet_id = ${route.wallet_id}::uuid
        AND payout.source_pot_id IS NOT DISTINCT FROM ${potId}::uuid
        AND payout.reservation_transaction_id IS NOT NULL
    ), in_flight AS (
      SELECT COALESCE(SUM(h.minor), 0) AS minor
      FROM holds h
      JOIN public.ledger_transactions reservation ON reservation.id = h.reservation_id
      LEFT JOIN public.ledger_transactions completion ON completion.id = h.completion_id
      WHERE reservation.posted_at <= ${cutoff}
        AND (completion.id IS NULL OR completion.posted_at > ${cutoff})
    )
    SELECT clock_timestamp() AS snapshot_at,
      balance.minor::text AS ledger_balance_minor,
      in_flight.minor::text AS in_flight_minor,
      balance.high_water::text AS high_water_entry_id
    FROM balance, in_flight
  `.execute(trx);

  const snapshot = result.rows[0];
  if (!snapshot) throw new Error("Account reconciliation snapshot did not return a result");
  if (cutoff.getTime() > new Date(snapshot.snapshot_at).getTime())
    throw new ReconciliationError("future_cutoff");

  function amount(value: string): bigint {
    const minor = BigInt(value);
    if (minor < 0n) throw new ReconciliationError("invalid_journal_balance");
    if (minor > MAX_LEDGER_AMOUNT) throw new ReconciliationError("amount_range_exceeded");
    return minor;
  }

  const reconciliation = await trx
    .insertInto("account_reconciliations")
    .values({
      merchant_id: intent.merchant_id,
      wallet_id: route.wallet_id,
      pot_id: route.pot_id,
      payment_provider_id: intent.payment_provider_id,
      currency: intent.currency,
      provider_account_reference: intent.provider_account_reference,
      run_key: intent.run_key,
      request_hash: intent.request_hash,
      statement_reference: intent.statement_reference,
      statement_as_of: cutoff,
      snapshot_at: new Date(snapshot.snapshot_at),
      provider_reported_minor: intent.provider_reported_minor,
      ledger_balance_minor: amount(snapshot.ledger_balance_minor),
      in_flight_minor: amount(snapshot.in_flight_minor),
      high_water_entry_id: amount(snapshot.high_water_entry_id),
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "account_reconciliation.recorded",
    target: { kind: "account_reconciliation", id: reconciliation.id },
    metadata: intent.request_id === undefined ? {} : { request_id: intent.request_id },
  });

  return { reconciliation, replayed: false };
}
