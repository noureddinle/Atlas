import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { payoutColumns } from "./columns.js";
import { PayoutError } from "./errors.js";
import { lockPayoutById } from "./queries.js";
import type { CancelPayoutInput, PayoutCommandResult } from "./types.js";

// Unsent requests only. Releasing a submitted transfer requires an authenticated
// definitive payment provider failure; transport timeouts must never release the hold.
export async function cancelPayoutRequest(
  trx: Transaction<Database>,
  input: CancelPayoutInput,
): Promise<PayoutCommandResult> {
  const scope = normalizeLedgerScope(input);
  const payoutId = normalizeLedgerUuid(input.payout_id);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const existing = await lockPayoutById(trx, { ...scope, payout_id: payoutId });
  if (!existing) throw new PayoutError("payout_not_found");
  if (
    existing.reservation_transaction_id === null ||
    existing.payment_provider_id === null ||
    existing.account_verification_id === null
  ) {
    throw new PayoutError("legacy_metadata_missing");
  }
  if (existing.status === "canceled" && existing.completion_transaction_id !== null)
    return { payout: existing, replayed: true };
  if (existing.status !== "requested") throw new PayoutError("not_cancelable");
  const released = await reverseLedgerTransaction(trx, {
    ...scope,
    transaction_id: existing.reservation_transaction_id,
    idempotency_key: `payout:${existing.id}:cancel`,
    actor,
    reason: "payout.canceled",
    ...(requestId === undefined ? {} : { request_id: requestId }),
  });
  const payout = await trx
    .updateTable("payouts")
    .set({ status: "canceled", completion_transaction_id: released.transaction.id })
    .where("id", "=", existing.id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("status", "=", "requested")
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: scope.merchant_id,
    actor,
    action: "payout.canceled",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: scope.mode,
      reversal_of: existing.reservation_transaction_id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  });
  return { payout, replayed: false };
}
