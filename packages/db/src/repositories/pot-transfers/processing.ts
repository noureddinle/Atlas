import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findPotById, lockPotById } from "../pots/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { potTransferColumns } from "./columns.js";
import { PotTransferError } from "./errors.js";
import { findPotTransferById, lockPotTransferById } from "./queries.js";
import { normalizePotTransferTarget } from "./validation.js";
import {
  assertPotTransferResult,
  preparePotTransferSubmission,
} from "./lifecycle.js";
import type {
  PotTransferCommandResult,
  PotTransferProcessingInput,
  PotTransferProcessingResult,
  RecordPotTransferSubmissionInput,
} from "./types.js";

export async function claimPotTransferForProcessing(
  trx: Transaction<Database>,
  input: PotTransferProcessingInput,
): Promise<PotTransferProcessingResult> {
  const target = normalizePotTransferTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const providerKey = `software:pot_transfer:${target.pot_transfer_id}`;

  const merchant = await lockMerchantById(trx, target.merchant_id);
  if (!merchant) throw new PotTransferError("merchant_not_found");

  const preview = await findPotTransferById(trx, target);

  if (!preview) throw new PotTransferError("pot_transfer_not_found");
  if (preview.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }
  if (preview.status !== "pending" && preview.status !== "processing") {
    throw new PotTransferError("not_processable");
  }

  const routingPot = await findPotById(trx, target);
  if (!routingPot) throw new PotTransferError("pot_not_found");

  if (preview.status === "processing") {
    if (
      preview.started_at === null ||
      routingPot.provider_pot_reference === null
    ) {
      throw new PotTransferError("account_configuration");
    }

    return {
      transfer: preview,
      claimed: false,
      provider_idempotency_key: providerKey,
      provider_pot_reference: routingPot.provider_pot_reference,
    };
  }

  if (!merchantMayOperate(merchant)) {
    throw new PotTransferError("merchant_not_eligible");
  }

  const providerAccount = await lockActiveProviderAccount(trx, {
    merchant_id: target.merchant_id,
    payment_provider_id: preview.payment_provider_id,
  });

  if (!providerAccount) {
    throw new PotTransferError("payment_provider_not_eligible");
  }

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (
    !wallet ||
    wallet.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotTransferError("wallet_not_eligible");
  }

  const pot = await lockPotById(trx, target);

  if (!pot) throw new PotTransferError("pot_not_found");
  if (
    pot.status !== "active" ||
    pot.provider_pot_reference === null ||
    pot.opening_started_at === null
  ) {
    throw new PotTransferError("pot_not_eligible");
  }

  const current = await lockPotTransferById(trx, target);

  if (!current) throw new PotTransferError("pot_transfer_not_found");
  if (current.status !== "pending" || current.started_at !== null) {
    throw new PotTransferError("not_processable");
  }
  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

  const limits = await findWalletTierLimits(trx, wallet.tier);

  if (!limits || limits.max_single_txn_minor <= 0n) {
    throw new PotTransferError("limits_invalid");
  }
  if (current.amount_minor > limits.max_single_txn_minor) {
    throw new PotTransferError("single_transaction_limit");
  }

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({ status: "processing" })
    .where("id", "=", current.id)
    .where("merchant_id", "=", target.merchant_id)
    .where("pot_id", "=", target.pot_id)
    .where("status", "=", "pending")
    .where("started_at", "is", null)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor,
    action: "pot_transfer.processing",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: requestId === undefined ? {} : { request_id: requestId },
  });

  return {
    transfer,
    claimed: true,
    provider_idempotency_key: providerKey,
    provider_pot_reference: pot.provider_pot_reference,
  };
}

export async function recordPotTransferSubmission(
  trx: Transaction<Database>,
  input: RecordPotTransferSubmissionInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferSubmission(input);

  if (!(await lockMerchantById(trx, command.merchant_id))) {
    throw new PotTransferError("merchant_not_found");
  }

  const preview = await findPotTransferById(trx, command);
  if (!preview) throw new PotTransferError("pot_transfer_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: command.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (!wallet) throw new PotTransferError("account_configuration");

  const pot = await lockPotById(trx, command);
  if (!pot) throw new PotTransferError("pot_not_found");

  const current = await lockPotTransferById(trx, command);

  if (!current) throw new PotTransferError("pot_transfer_not_found");
  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

  assertPotTransferResult(current, pot, command);

  if (
    current.provider_transfer_reference === command.provider_transfer_reference &&
    current.started_at !== null &&
    ["processing", "succeeded", "failed"].includes(current.status)
  ) {
    return { transfer: current, replayed: true };
  }

  if (current.status !== "processing" || current.started_at === null) {
    throw new PotTransferError("not_confirmable");
  }

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({ provider_transfer_reference: command.provider_transfer_reference })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("pot_id", "=", command.pot_id)
    .where("status", "=", "processing")
    .where("started_at", "is not", null)
    .where("provider_transfer_reference", "is", null)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot_transfer.submitted",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata:
      command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { transfer, replayed: false };
}