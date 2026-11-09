import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { findPaymentProviderReceivableAccount } from "../receivable-accounts/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { paymentColumns } from "./columns.js";
import { PaymentError, PaymentOutcomeConflictError } from "./errors.js";
import { appendPaymentOutcomeEvent } from "./history.js";
import {
  assertPaymentOutcome,
  paymentCancellationCodes,
  paymentFailureCodes,
  preparePaymentOutcome,
} from "./outcomes.js";
import { lockPaymentById } from "./queries.js";
import type {
  ConfirmPaymentCanceledInput,
  ConfirmPaymentFailedInput,
  ConfirmPaymentSucceededInput,
  PaymentCommandResult,
} from "./types.js";

// Actual confirmed receipts must remain recordable after eligibility changes.
// Caps are admission controls; deferred SQL freezes an over-limit wallet for review.
export async function confirmPaymentSucceeded(
  trx: Transaction<Database>,
  input: ConfirmPaymentSucceededInput,
): Promise<PaymentCommandResult> {
  const command = preparePaymentOutcome(input);
  if (command.provider_transaction_reference === null)
    throw new RangeError("Successful payment requires a payment provider transaction reference");
  if (!(input.succeeded_at instanceof Date) || !Number.isFinite(input.succeeded_at.getTime()))
    throw new RangeError("Payment provider success timestamp must be a valid Date");
  const succeededAt = new Date(input.succeeded_at.getTime());
  const payment = await lockPaymentById(trx, command);
  if (!payment) throw new PaymentError("payment_not_found");
  assertPaymentOutcome(payment, command);
  if (payment.status === "succeeded") {
    if (payment.succeeded_at?.getTime() !== succeededAt.getTime())
      throw new PaymentOutcomeConflictError();
    return { payment, replayed: true };
  }
  if (payment.status === "failed" || payment.status === "canceled")
    throw new PaymentOutcomeConflictError();
  if (payment.status !== "pending" || payment.pending_at === null || payment.wallet_id === null)
    throw new PaymentError("not_confirmable");
  const scope = { ...command, wallet_id: payment.wallet_id, currency: payment.currency };
  if (!(await lockWalletById(trx, scope))) throw new PaymentError("account_configuration");
  const accounts = await listWalletLedgerAccounts(trx, scope);
  const pending = accounts.find((account) => account.type === "merchant_pending");
  const receivable = await findPaymentProviderReceivableAccount(trx, scope);
  if (!pending || !receivable) throw new PaymentError("account_configuration");
  const capture = await postLedgerTransaction(trx, {
    ...command,
    type: "payment_captured",
    idempotency_key: `payment:${payment.id}:captured`,
    reason: "payment.succeeded",
    entries: [
      {
        account_id: receivable.id,
        direction: "debit",
        amount_minor: payment.amount_minor,
        currency: payment.currency,
      },
      {
        account_id: pending.id,
        direction: "credit",
        amount_minor: payment.amount_minor,
        currency: payment.currency,
      },
    ],
  });
  const updated = await trx
    .updateTable("payments")
    .set({
      status: "succeeded",
      provider_transaction_reference: command.provider_transaction_reference,
      succeeded_at: succeededAt,
      capture_transaction_id: capture.transaction.id,
      outcome_source: command.source,
    })
    .where("id", "=", payment.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(paymentColumns)
    .executeTakeFirstOrThrow();
  await appendPaymentOutcomeEvent(trx, updated, command.source);
  await sql`SELECT public.review_payment_capture(${payment.id}::uuid)`.execute(trx);
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payment.succeeded",
    target: { kind: "payment", id: payment.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payment: updated, replayed: false };
}

async function confirmNotCaptured(
  trx: Transaction<Database>,
  input: ConfirmPaymentFailedInput | ConfirmPaymentCanceledInput,
  status: "failed" | "canceled",
): Promise<PaymentCommandResult> {
  const command = preparePaymentOutcome(input);
  const failureCode = input.failure_code;
  const allowed: readonly string[] =
    status === "failed" ? paymentFailureCodes : paymentCancellationCodes;
  if (!allowed.includes(failureCode))
    throw new RangeError("Unknown definitive paymentProvider failure/cancellation code");
  const payment = await lockPaymentById(trx, command);
  if (!payment) throw new PaymentError("payment_not_found");
  assertPaymentOutcome(payment, command);
  if (payment.status === status) {
    if (
      payment.failure_code !== failureCode ||
      payment.provider_transaction_reference !== command.provider_transaction_reference
    )
      throw new PaymentOutcomeConflictError();
    return { payment, replayed: true };
  }
  if (["succeeded", "failed", "canceled"].includes(payment.status))
    throw new PaymentOutcomeConflictError();
  if (payment.status !== "pending" || payment.pending_at === null)
    throw new PaymentError("not_confirmable");
  const updated = await trx
    .updateTable("payments")
    .set({
      status,
      failure_code: failureCode,
      provider_transaction_reference: command.provider_transaction_reference,
      outcome_source: command.source,
    })
    .where("id", "=", payment.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(paymentColumns)
    .executeTakeFirstOrThrow();
  await appendPaymentOutcomeEvent(trx, updated, command.source);
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: status === "failed" ? "payment.failed" : "payment.canceled",
    target: { kind: "payment", id: payment.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payment: updated, replayed: false };
}
export function confirmPaymentFailed(
  trx: Transaction<Database>,
  input: ConfirmPaymentFailedInput,
): Promise<PaymentCommandResult> {
  return confirmNotCaptured(trx, input, "failed");
}
export function confirmPaymentCanceled(
  trx: Transaction<Database>,
  input: ConfirmPaymentCanceledInput,
): Promise<PaymentCommandResult> {
  return confirmNotCaptured(trx, input, "canceled");
}
