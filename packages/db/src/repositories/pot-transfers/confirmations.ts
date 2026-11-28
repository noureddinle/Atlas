import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPotById } from "../pots/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { billingUuid } from "../shared/billing.js";
import { normalizePotTransferTarget } from "./validation.js";
import { potTransferColumns } from "./columns.js";
import {
  PotTransferError,
  PotTransferOutcomeConflictError,
} from "./errors.js";
import {
  assertPotTransferResult,
  preparePotTransferFailed,
  preparePotTransferSubmission,
} from "./lifecycle.js";
import { archivePotTransferSourceEarmark } from "./earmark.js";
import { findPotTransferById, lockPotTransferById } from "./queries.js";
import type {
  ConfirmPotTransferFailedInput,
  ConfirmPotTransferSucceededInput,
  PotTransferCommandResult,
  PotTransferTarget,
  RejectPendingPotTransferInput,
} from "./types.js";

async function lockPotTransferOutcome(
  trx: Transaction<Database>,
  target: PotTransferTarget,
) {
  if (!(await lockMerchantById(trx, target.merchant_id))) {
    throw new PotTransferError("merchant_not_found");
  }

  const preview = await findPotTransferById(trx, target);
  if (!preview) throw new PotTransferError("pot_transfer_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (!wallet) throw new PotTransferError("account_configuration");

  const pot = await lockPotById(trx, target);
  if (!pot) throw new PotTransferError("pot_not_found");

  const transfer = await lockPotTransferById(trx, target);
  if (!transfer) throw new PotTransferError("pot_transfer_not_found");

  return { pot, transfer };
}

export async function confirmPotTransferSucceeded(
  trx: Transaction<Database>,
  input: ConfirmPotTransferSucceededInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferSubmission(input);
  const { pot, transfer: current } = await lockPotTransferOutcome(trx, command);

  assertPotTransferResult(current, pot, command);

  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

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
  const available = accounts.find(
    (account) => account.type === "merchant_available",
  );
  const reserved = accounts.find(
    (account) => account.type === "merchant_reserved",
  );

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
        account_id:
          current.direction === "in" ? pot.ledger_account_id : available.id,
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
    .where("pot_id", "=", command.pot_id)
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
    metadata:
      command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { transfer, replayed: false };
}

export async function confirmPotTransferFailed(
  trx: Transaction<Database>,
  input: ConfirmPotTransferFailedInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferFailed(input);
  const { pot, transfer: current } = await lockPotTransferOutcome(trx, command);

  assertPotTransferResult(current, pot, command);

  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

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
    .where("pot_id", "=", command.pot_id)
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
  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const failureCode = input.failure_code;

  if (
    failureCode !== "wallet_not_eligible" &&
    failureCode !== "pot_not_eligible" &&
    failureCode !== "limits_exceeded"
  ) {
    throw new RangeError("Unknown pending pot transfer rejection code");
  }

  const { transfer: current } = await lockPotTransferOutcome(trx, target);

  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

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
    .where("pot_id", "=", target.pot_id)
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