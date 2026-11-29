import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findWalletLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { potTransferColumns } from "./columns.js";
import { lockTransferContext, lockTransferPots, potIsTransferable } from "./context.js";
import { PotTransferError } from "./errors.js";
import { assertPotTransferResult, preparePotTransferSubmission } from "./lifecycle.js";
import { findPotTransferById, lockPotTransferById } from "./queries.js";
import type {
  PotTransferCommandResult,
  PotTransferProcessingInput,
  PotTransferProcessingResult,
  RecordPotTransferSubmissionInput,
} from "./types.js";
import { normalizePotTransferTarget } from "./validation.js";

function potTransferProviderIdempotencyKey(transferId: string): string {
  return `software:pot_transfer:${transferId}`;
}

// Commit the claim before gateway I/O. Only claimed=true authorizes the first
// dispatch; later attempts recover the same instruction with the same key.
export async function claimPotTransferForProcessing(
  trx: Transaction<Database>,
  input: PotTransferProcessingInput,
): Promise<PotTransferProcessingResult> {
  const target = normalizePotTransferTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const providerKey = potTransferProviderIdempotencyKey(target.pot_transfer_id);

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

  if (preview.status === "processing") {
    const pots = await lockTransferPots(trx, target.merchant_id, preview);

    if (preview.started_at === null) {
      throw new PotTransferError("account_configuration");
    }

    return {
      transfer: preview,
      claimed: false,
      provider_idempotency_key: providerKey,
      source_provider_pot_reference: pots.source?.provider_pot_reference ?? null,
      destination_provider_pot_reference: pots.destination?.provider_pot_reference ?? null,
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
    wallet?.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotTransferError("wallet_not_eligible");
  }

  const pots = await lockTransferPots(trx, target.merchant_id, preview);

  for (const pot of [pots.source, pots.destination]) {
    if (pot !== null && !potIsTransferable(pot)) {
      throw new PotTransferError("pot_not_eligible");
    }
  }

  const current = await lockPotTransferById(trx, target);

  if (!current) throw new PotTransferError("pot_transfer_not_found");
  if (current.status !== "pending" || current.started_at !== null) {
    throw new PotTransferError("not_processable");
  }

  const limits = await findWalletLimits(trx, {
    merchant_id: target.merchant_id,
    wallet_id: wallet.id,
    currency: wallet.currency,
  });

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
    source_provider_pot_reference: pots.source?.provider_pot_reference ?? null,
    destination_provider_pot_reference: pots.destination?.provider_pot_reference ?? null,
  };
}

export async function recordPotTransferSubmission(
  trx: Transaction<Database>,
  input: RecordPotTransferSubmissionInput,
): Promise<PotTransferCommandResult> {
  const command = preparePotTransferSubmission(input);
  const { transfer: current, ...context } = await lockTransferContext(trx, command);

  assertPotTransferResult(current, context, command);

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
    metadata: command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { transfer, replayed: false };
}
