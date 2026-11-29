import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { billingUuid } from "../shared/billing.js";
import { potTransferColumns } from "./columns.js";
import { lockTransferContext } from "./context.js";
import { PotTransferError } from "./errors.js";
import type { CancelPotTransferInput, PotTransferCommandResult } from "./types.js";
import { normalizePotTransferTarget } from "./validation.js";

// Unsent requests only: the hold is released exactly once by reversing it.
export async function cancelPotTransferRequest(
  trx: Transaction<Database>,
  input: CancelPotTransferInput,
): Promise<PotTransferCommandResult> {
  const target = normalizePotTransferTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);

  const { transfer: current } = await lockTransferContext(trx, target);

  if (current.status === "canceled" && current.completion_transaction_id !== null) {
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
