import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPotById } from "../pots/queries.js";
import { billingUuid } from "../shared/billing.js";
import { lockWalletById } from "../wallets/queries.js";
import { potTransferColumns } from "./columns.js";
import { PotTransferError } from "./errors.js";
import { findPotTransferById, lockPotTransferById } from "./queries.js";
import type {
  CancelPotTransferInput,
  PotTransferCommandResult,
} from "./types.js";
import { normalizePotTransferTarget } from "./validation.js";

export async function cancelPotTransferRequest(
  trx: Transaction<Database>,
  input: CancelPotTransferInput,
): Promise<PotTransferCommandResult> {
  const target = normalizePotTransferTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);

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

  if (!(await lockPotById(trx, target))) {
    throw new PotTransferError("pot_not_found");
  }

  const current = await lockPotTransferById(trx, target);

  if (!current) throw new PotTransferError("pot_transfer_not_found");
  if (current.reservation_transaction_id === null) {
    throw new PotTransferError("account_configuration");
  }

  if (
    current.status === "canceled" &&
    current.completion_transaction_id !== null
  ) {
    return { transfer: current, replayed: true };
  }

  if (current.status !== "pending" || current.started_at !== null) {
    throw new PotTransferError("not_cancelable");
  }

  const release = await reverseLedgerTransaction(trx, {
    merchant_id: target.merchant_id,
    transaction_id: current.reservation_transaction_id,
    idempotency_key: `pot_transfer:${current.id}:cancel`,
    actor,
    reason: "pot_transfer.canceled",
    ...(requestId === undefined ? {} : { request_id: requestId }),
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({
      status: "canceled",
      completion_transaction_id: release.transaction.id,
    })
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
    action: "pot_transfer.canceled",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: {
      reversal_of: current.reservation_transaction_id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });

  return { transfer, replayed: false };
}