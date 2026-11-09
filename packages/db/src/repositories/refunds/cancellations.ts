import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import { refundColumns } from "./columns.js";
import { RefundError } from "./errors.js";
import { prepareRefundCancellation } from "./intent.js";
import { lockRefundById } from "./queries.js";
import type { CancelRefundInput, RefundCommandResult } from "./types.js";
export async function cancelRefundRequest(
  trx: Transaction<Database>,
  input: CancelRefundInput,
): Promise<RefundCommandResult> {
  const command = prepareRefundCancellation(input);
  const existing = await lockRefundById(trx, command);
  if (!existing) throw new RefundError("refund_not_found");
  if (
    existing.reservation_transaction_id === null ||
    existing.merchant_id === null ||
    existing.mode === null ||
    existing.wallet_id === null ||
    existing.payment_provider_id === null
  )
    throw new RefundError("legacy_metadata_missing");
  if (existing.status === "canceled" && existing.completion_transaction_id !== null)
    return { refund: existing, replayed: true };
  if (existing.status !== "requested") throw new RefundError("not_cancelable");
  const release = await reverseLedgerTransaction(trx, {
    ...command,
    transaction_id: existing.reservation_transaction_id,
    idempotency_key: `refund:${existing.id}:cancel`,
    reason: "refund.canceled",
  });
  const refund = await trx
    .updateTable("refunds")
    .set({ status: "canceled", completion_transaction_id: release.transaction.id })
    .where("id", "=", existing.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "=", "requested")
    .returning(refundColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "refund.canceled",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: command.mode,
      reversal_of: existing.reservation_transaction_id,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { refund, replayed: false };
}
