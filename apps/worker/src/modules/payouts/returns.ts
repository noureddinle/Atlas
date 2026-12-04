import {
  confirmPayoutReturned,
  type DatabaseClient,
  type DatabaseTransaction,
  findPayoutById,
  findPayoutReturnByPayoutId,
  PayoutError,
  withTransaction,
} from "@atlas/db";
import { PayoutProcessingError } from "./errors.js";
import { appendPayoutEvent } from "./events.js";
import type { PayoutProviderReturnResult, PayoutReturnOutcome } from "./types.js";

const actor = { kind: "system", name: "scheduler" } as const;

export async function recordPayoutReturn(
  trx: DatabaseTransaction,
  result: PayoutProviderReturnResult,
  signal?: AbortSignal,
): Promise<PayoutReturnOutcome> {
  signal?.throwIfAborted();
  const target = {
    merchant_id: result.merchant_id.toLowerCase(),
    payout_id: result.payout_id.toLowerCase(),
  };

  const payout = await findPayoutById(trx, target);
  signal?.throwIfAborted();
  if (!payout) throw new PayoutError("payout_not_found");
  if (
    result.payment_provider_id !== payout.payment_provider_id ||
    result.account_id.toLowerCase() !== payout.recipient_id ||
    result.amount_minor !== payout.amount_minor ||
    result.currency !== payout.currency
  ) {
    throw new PayoutProcessingError("result_binding_mismatch");
  }

  // The bank can report a return before our worker has recorded the payment as
  // paid. That is not a conflict: retry once the paid result is in.
  if (payout.status === "processing") {
    throw new PayoutProcessingError("recovery_pending");
  }
  if (result.provider_transfer_reference !== payout.provider_transfer_reference) {
    throw new PayoutProcessingError("result_binding_mismatch");
  }

  const previous = await findPayoutReturnByPayoutId(trx, target);
  signal?.throwIfAborted();
  if (
    previous &&
    previous.provider_return_reference === result.provider_return_reference &&
    previous.reason_code === result.reason_code &&
    previous.returned_at.getTime() === result.returned_at.getTime()
  ) {
    return { payoutId: payout.id, replayed: true, eventsCreated: 0 };
  }

  // Locks merchant, wallet, source pot, then payout. A second delivery of the
  // same return waits here, then sees the stored return and replays.
  const recorded = await confirmPayoutReturned(trx, {
    ...target,
    payment_provider_id: result.payment_provider_id,
    provider_transfer_reference: result.provider_transfer_reference,
    amount_minor: result.amount_minor,
    currency: result.currency,
    provider_return_reference: result.provider_return_reference,
    reason_code: result.reason_code,
    returned_at: result.returned_at,
    actor,
  });
  signal?.throwIfAborted();

  // A bank retry replays: the first delivery already wrote the event.
  if (!recorded.replayed) {
    await appendPayoutEvent(trx, recorded.payout, recorded.payout_return);
  }
  signal?.throwIfAborted();

  return {
    payoutId: recorded.payout.id,
    replayed: recorded.replayed,
    eventsCreated: recorded.replayed ? 0 : 1,
  };
}

export function createPayoutReturnRecorder({ db }: { db: DatabaseClient }) {
  return {
    record(result: PayoutProviderReturnResult, signal?: AbortSignal): Promise<PayoutReturnOutcome> {
      return withTransaction(db, (trx) => recordPayoutReturn(trx, result, signal));
    },
  };
}

export type PayoutReturnRecorder = ReturnType<typeof createPayoutReturnRecorder>;
