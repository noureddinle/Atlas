import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { serializeAuditActor } from "../audit-logs/validation.js";
import { normalizeLedgerActor, normalizeLedgerUuid } from "../ledger/validation.js";
import { monitoringAlertColumns } from "./columns.js";
import { MonitoringAlertError } from "./errors.js";
import type {
  ChangeMonitoringAlertStatusInput,
  MonitoringAlert,
  RaiseMonitoringAlertInput,
  RaiseMonitoringAlertResult,
} from "./types.js";
import { alertTransitions, assertAlertStatus, assertRaiseAlertInput } from "./validation.js";

const now = sql<Date>`statement_timestamp()`;
const optionalUuid = (value: string | null | undefined) =>
  value == null ? null : normalizeLedgerUuid(value);

// Every subject must belong to the alert's merchant and be live: test-mode
// activity is never an AML signal and must not mix with live evidence.
async function assertOwnedLive(
  trx: Transaction<Database>,
  table: "wallets" | "payments" | "payouts" | "ledger_transactions",
  id: string | null,
  merchantId: string,
): Promise<void> {
  if (id === null) return;
  const row = await trx
    .selectFrom(table)
    .select("mode")
    .where("id", "=", id)
    .where("merchant_id", "=", merchantId)
    .executeTakeFirst();
  if (!row) throw new MonitoringAlertError("reference_mismatch");
  if (row.mode !== "live") throw new MonitoringAlertError("test_mode_subject");
}

// Rules engine / workers. One open-or-reviewing alert per merchant, rule and
// subject: a rule firing again returns the existing alert instead of flooding
// the review queue. Raising is serialized per (merchant, rule) with an
// advisory lock, so concurrent workers cannot create duplicates.
// Alerts are internal: never expose them to merchants or assistant tools.
// Their audit records therefore carry no merchant_id, so they never appear in
// the merchant's own audit log (no "tipping off"); the alert links the merchant.
export async function raiseMonitoringAlert(
  trx: Transaction<Database>,
  input: RaiseMonitoringAlertInput,
): Promise<RaiseMonitoringAlertResult> {
  assertRaiseAlertInput(input);
  const merchantId = normalizeLedgerUuid(input.merchant_id);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const subject = {
    wallet_id: optionalUuid(input.wallet_id),
    payment_id: optionalUuid(input.payment_id),
    payout_id: optionalUuid(input.payout_id),
    ledger_transaction_id: optionalUuid(input.ledger_transaction_id),
  };

  const merchant = await trx
    .selectFrom("merchants")
    .select("id")
    .where("id", "=", merchantId)
    .executeTakeFirst();
  if (!merchant) throw new MonitoringAlertError("merchant_not_found");
  await assertOwnedLive(trx, "wallets", subject.wallet_id, merchantId);
  await assertOwnedLive(trx, "payments", subject.payment_id, merchantId);
  await assertOwnedLive(trx, "payouts", subject.payout_id, merchantId);
  await assertOwnedLive(trx, "ledger_transactions", subject.ledger_transaction_id, merchantId);

  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`monitoring_alert:${merchantId}:${input.rule_code}`}, 0))`.execute(
    trx,
  );

  const existing = await trx
    .selectFrom("monitoring_alerts")
    .select(monitoringAlertColumns)
    .where("merchant_id", "=", merchantId)
    .where("rule_code", "=", input.rule_code)
    .where("status", "in", ["open", "reviewing"])
    .where("wallet_id", "is not distinct from", subject.wallet_id)
    .where("payment_id", "is not distinct from", subject.payment_id)
    .where("payout_id", "is not distinct from", subject.payout_id)
    .where("ledger_transaction_id", "is not distinct from", subject.ledger_transaction_id)
    .orderBy("created_at", "asc")
    .limit(1)
    // Row lock: if a reviewer is dismissing this alert right now, wait for the
    // outcome. PostgreSQL then re-checks the status, so a dismissed alert is
    // skipped and a new one is raised instead of the hit being lost.
    .forUpdate()
    .executeTakeFirst();
  if (existing) return { alert: existing, created: false };

  const alert = await trx
    .insertInto("monitoring_alerts")
    .values({
      merchant_id: merchantId,
      rule_code: input.rule_code,
      severity: input.severity,
      status: "open",
      ...subject,
      details: input.details,
      created_at: now,
    })
    .returning(monitoringAlertColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: null,
    actor,
    action: "monitoring_alert.raised",
    target: { kind: "monitoring_alert", id: alert.id },
    metadata: requestId === undefined ? {} : { request_id: requestId },
  });
  return { alert, created: true };
}

// Review workflow: open ⇄ reviewing → escalated → dismissed. Optimistic on the
// status the reviewer saw. The reviewer is recorded on the alert and audited.
export async function changeMonitoringAlertStatus(
  trx: Transaction<Database>,
  input: ChangeMonitoringAlertStatusInput,
): Promise<MonitoringAlert> {
  const alertId = normalizeLedgerUuid(input.alert_id);
  assertAlertStatus(input.expected_status);
  assertAlertStatus(input.status);
  const actor = normalizeLedgerActor(input.actor);
  if (actor.kind === "api_key") throw new MonitoringAlertError("actor_not_allowed");
  if (!alertTransitions[input.expected_status].includes(input.status)) {
    throw new MonitoringAlertError("invalid_transition");
  }
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const reviewing = input.status !== "open";

  const alert = await trx
    .updateTable("monitoring_alerts")
    .set({
      status: input.status,
      reviewed_by: reviewing ? serializeAuditActor(actor) : null,
      reviewed_at: reviewing ? now : null,
    })
    .where("id", "=", alertId)
    .where("status", "=", input.expected_status)
    .returning(monitoringAlertColumns)
    .executeTakeFirst();
  if (!alert) {
    const exists = await trx
      .selectFrom("monitoring_alerts")
      .select("id")
      .where("id", "=", alertId)
      .executeTakeFirst();
    throw new MonitoringAlertError(exists ? "stale_status" : "alert_not_found");
  }
  await appendAuditLog(trx, {
    merchant_id: null,
    actor,
    action: "monitoring_alert.status_changed",
    target: { kind: "monitoring_alert", id: alert.id },
    metadata: {
      from_alert_status: input.expected_status,
      to_alert_status: input.status,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });
  return alert;
}
