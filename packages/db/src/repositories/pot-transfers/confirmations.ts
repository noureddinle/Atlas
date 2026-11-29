import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { billingUuid } from "../shared/billing.js";
import { potTransferColumns } from "./columns.js";
import { lockTransferContext } from "./context.js";
import { archivePotTransferSourceEarmark } from "./earmark.js";
import { PotTransferError, PotTransferOutcomeConflictError } from "./errors.js";
import {
  assertPotTransferResult,
  preparePotTransferFailed,
  preparePotTransferSubmission,
} from "./lifecycle.js";
import type {
  ConfirmPotTransferFailedInput,
  ConfirmPotTransferSucceededInput,
  PotTransferCommandResult,
  RejectPendingPotTransferInput,
} from "./types.js";
import { normalizePotTransferTarget } from "./validation.js";

export async function confirmPotTransferSucceeded(
  trx: Transaction<Database>,
  input: ConfirmPotTransferSucceededInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferSubmission(input);
  const { transfer: current, ...context } = await lockTransferContext(trx, command);

  assertPotTransferResult(current, context, command);

  if (current.status === "succeeded") {
    if (current.completion_transaction_id === null) {
      throw new PotTransferError("account_configuration");
    }

    return { transfer: current, replayed: true };
  }

  if (current.status === "failed" || current.status === "canceled") {
    throw new PotTransferOutcomeConflictError();
  }
  if (current.status !== "processing" || current.started_at === null) {
    throw new PotTransferError("not_confirmable");
  }

  const accounts = await listWalletLedgerAccounts(trx, {
    merchant_id: current.merchant_id,
    wallet_id: current.wallet_id,
    currency: current.currency,
  });
  const available = accounts.find((account) => account.type === "merchant_available");
  const reserved = accounts.find((account) => account.type === "merchant_reserved");

  if (!available || !reserved) {
    throw new PotTransferError("account_configuration");
  }

  const completion = await postLedgerTransaction(trx, {
    merchant_id: current.merchant_id,
    type: "pot_transfer",
    pot_transfer_id: current.id,
    idempotency_key: `pot_transfer:${current.id}:succeeded`,
    actor: command.actor,
    reason: "pot_transfer.succeeded",
    ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    entries: [
      {
        account_id: reserved.id,
        direction: "debit",
        amount_minor: current.amount_minor,
        currency: current.currency,
      },
      {
        account_id: context.destination?.ledger_account_id ?? available.id,
        direction: "credit",
        amount_minor: current.amount_minor,
        currency: current.currency,
      },
    ],
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({
      status: "succeeded",
      provider_transfer_reference: command.provider_transfer_reference,
      completion_transaction_id: completion.transaction.id,
    })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "processing")
    .where("started_at", "is not", null)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await archivePotTransferSourceEarmark(trx, transfer, command);

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot_transfer.succeeded",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { transfer, replayed: false };
}

export async function confirmPotTransferFailed(
  trx: Transaction<Database>,
  input: ConfirmPotTransferFailedInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferFailed(input);
  const { transfer: current, ...context } = await lockTransferContext(trx, command);

  assertPotTransferResult(current, context, command);

  if (current.status === "failed") {
    if (current.failure_code !== command.failure_code) {
      throw new PotTransferOutcomeConflictError();
    }
    if (current.completion_transaction_id === null) {
      throw new PotTransferError("account_configuration");
    }

    return { transfer: current, replayed: true };
  }

  if (current.status === "succeeded" || current.status === "canceled") {
    throw new PotTransferOutcomeConflictError();
  }
  if (current.status !== "processing" || current.started_at === null) {
    throw new PotTransferError("not_confirmable");
  }

  const release = await reverseLedgerTransaction(trx, {
    merchant_id: current.merchant_id,
    transaction_id: current.reservation_transaction_id,
    idempotency_key: `pot_transfer:${current.id}:failed`,
    actor: command.actor,
    reason: "pot_transfer.failed",
    ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({
      status: "failed",
      provider_transfer_reference: command.provider_transfer_reference,
      failure_code: command.failure_code,
      completion_transaction_id: release.transaction.id,
    })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "processing")
    .where("started_at", "is not", null)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot_transfer.failed",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: {
      reversal_of: current.reservation_transaction_id,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });

  return { transfer, replayed: false };
}

export async function rejectPendingPotTransfer(
  trx: Transaction<Database>,
  input: RejectPendingPotTransferInput,
): Promise<PotTransferCommandResult> {
  const target = normalizePotTransferTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const failureCode = input.failure_code;

  if (
    failureCode !== "wallet_not_eligible" &&
    failureCode !== "pot_not_eligible" &&
    failureCode !== "limits_exceeded"
  ) {
    throw new RangeError("Unknown pending pot transfer rejection code");
  }

  const { transfer: current } = await lockTransferContext(trx, target);

  if (current.status === "failed") {
    if (current.started_at !== null || current.failure_code !== failureCode) {
      throw new PotTransferOutcomeConflictError();
    }
    if (current.completion_transaction_id === null) {
      throw new PotTransferError("account_configuration");
    }

    return { transfer: current, replayed: true };
  }

  if (current.status === "succeeded" || current.status === "canceled") {
    throw new PotTransferOutcomeConflictError();
  }
  if (
    current.status !== "pending" ||
    current.started_at !== null ||
    current.provider_transfer_reference !== null
  ) {
    throw new PotTransferError("not_confirmable");
  }

  const release = await reverseLedgerTransaction(trx, {
    merchant_id: current.merchant_id,
    transaction_id: current.reservation_transaction_id,
    idempotency_key: `pot_transfer:${current.id}:rejected`,
    actor,
    reason: "pot_transfer.rejected",
    ...(requestId === undefined ? {} : { request_id: requestId }),
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({
      status: "failed",
      failure_code: failureCode,
      completion_transaction_id: release.transaction.id,
    })
    .where("id", "=", current.id)
    .where("merchant_id", "=", target.merchant_id)
    .where("status", "=", "pending")
    .where("started_at", "is", null)
    .where("provider_transfer_reference", "is", null)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor,
    action: "pot_transfer.failed",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: {
      reversal_of: current.reservation_transaction_id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });

  return { transfer, replayed: false };
}
