import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { findPaymentById } from "../payments/queries.js";
import { findPaymentProviderSafeguardAccount } from "../safeguarding-accounts/queries.js";
import { refundColumns } from "./columns.js";
import { RefundError, RefundOutcomeConflictError } from "./errors.js";
import { lockRefundById } from "./queries.js";
import type {
  ConfirmRefundFailedInput,
  ConfirmRefundSucceededInput,
  RefundCommandResult,
} from "./types.js";
import {
  assertManagedRefund,
  assertRefundPayment,
  assertRefundResult,
  prepareRefundFailed,
  prepareRefundSucceeded,
} from "./validation.js";

export async function confirmRefundSucceeded(
  trx: Transaction<Database>,
  input: ConfirmRefundSucceededInput,
): Promise<RefundCommandResult> {
  const command = prepareRefundSucceeded(input);
  const refund = await lockRefundById(trx, command);

  if (!refund) throw new RefundError("refund_not_found");
  assertManagedRefund(refund);

  const payment = await findPaymentById(trx, {
    ...command,
    payment_id: refund.payment_id,
  });
  assertRefundPayment(refund, payment);
  assertRefundResult(refund, payment, command);

  if (refund.status === "succeeded") {
    if (refund.succeeded_at?.getTime() !== command.succeeded_at.getTime()) {
      throw new RefundOutcomeConflictError();
    }
    return { refund, replayed: true };
  }

  if (refund.status === "failed" || refund.status === "canceled") {
    throw new RefundOutcomeConflictError();
  }

  if (!["processing", "pending"].includes(refund.status) || refund.processing_started_at === null) {
    throw new RefundError("not_confirmable");
  }

  const refundedAmount = payment.amount_refunded_minor + refund.amount_minor;
  if (refundedAmount > payment.amount_minor) {
    throw new RefundOutcomeConflictError();
  }

  const scope = {
    ...command,
    payment_provider_id: refund.payment_provider_id,
    wallet_id: refund.wallet_id,
    currency: refund.currency,
  };

  const accounts = await listWalletLedgerAccounts(trx, scope);
  const reserved = accounts.find((account) => account.type === "merchant_reserved");
  const safeguard = await findPaymentProviderSafeguardAccount(trx, scope);

  if (!reserved || !safeguard) {
    throw new RefundError("account_configuration");
  }

  const completion = await postLedgerTransaction(trx, {
    ...command,
    type: "refund",
    payment_id: payment.id,
    refund_id: refund.id,
    idempotency_key: `refund:${refund.id}:succeeded`,
    reason: "refund.succeeded",
    entries: [
      {
        account_id: reserved.id,
        direction: "debit",
        amount_minor: refund.amount_minor,
        currency: refund.currency,
      },
      {
        account_id: safeguard.id,
        direction: "credit",
        amount_minor: refund.amount_minor,
        currency: refund.currency,
      },
    ],
  });

  const updated = await trx
    .updateTable("refunds")
    .set({
      status: "succeeded",
      provider_refund_reference: command.provider_refund_reference,
      succeeded_at: command.succeeded_at,
      completion_transaction_id: completion.transaction.id,
    })
    .where("id", "=", refund.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "in", ["processing", "pending"])
    .returning(refundColumns)
    .executeTakeFirstOrThrow();

  const updatedPayment = await trx
    .updateTable("payments")
    .set({
      amount_refunded_minor: refundedAmount,
      status: refundedAmount === payment.amount_minor ? "refunded" : "partially_refunded",
    })
    .where("id", "=", payment.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(["version", "status"])
    .executeTakeFirstOrThrow();

  await trx
    .insertInto("payment_events")
    .values({
      payment_id: payment.id,
      payment_version: updatedPayment.version,
      from_status: payment.status,
      to_status: updatedPayment.status,
      source: "refund",
      data: { refund_id: refund.id },
    })
    .execute();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "refund.succeeded",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });

  return { refund: updated, replayed: false };
}

export async function confirmRefundFailed(
  trx: Transaction<Database>,
  input: ConfirmRefundFailedInput,
): Promise<RefundCommandResult> {
  const command = prepareRefundFailed(input);
  const refund = await lockRefundById(trx, command);

  if (!refund) throw new RefundError("refund_not_found");
  assertManagedRefund(refund);

  const payment = await findPaymentById(trx, {
    ...command,
    payment_id: refund.payment_id,
  });
  assertRefundPayment(refund, payment);
  assertRefundResult(refund, payment, command);

  if (refund.status === "failed") {
    if (refund.failure_code !== command.failure_code) {
      throw new RefundOutcomeConflictError();
    }
    return { refund, replayed: true };
  }

  if (refund.status === "succeeded" || refund.status === "canceled") {
    throw new RefundOutcomeConflictError();
  }

  if (!["processing", "pending"].includes(refund.status) || refund.processing_started_at === null) {
    throw new RefundError("not_confirmable");
  }

  const release = await reverseLedgerTransaction(trx, {
    ...command,
    transaction_id: refund.reservation_transaction_id,
    idempotency_key: `refund:${refund.id}:failed`,
    reason: "refund.failed",
  });

  const updated = await trx
    .updateTable("refunds")
    .set({
      status: "failed",
      provider_refund_reference: command.provider_refund_reference,
      failure_code: command.failure_code,
      completion_transaction_id: release.transaction.id,
    })
    .where("id", "=", refund.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "in", ["processing", "pending"])
    .returning(refundColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "refund.failed",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: command.mode,
      reversal_of: refund.reservation_transaction_id,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });

  return { refund: updated, replayed: false };
}
