import type { ProcessPayoutPayload } from "@software/contract";
import {
  claimPayoutForProcessing,
  confirmPayoutFailed,
  confirmPayoutPaid,
  lockPayoutById,
  PayoutError,
  recordPayoutSubmission,
  withTransaction,
} from "@software/db";
import { PayoutProcessingError } from "./errors.js";
import { appendPayoutEvent } from "./events.js";
import type { PayoutProcessingOutcome, PayoutsServiceOptions } from "./types.js";

export function createPayoutsProcessor({ db, submitPayout, recoverPayout }: PayoutsServiceOptions) {
  if (typeof submitPayout !== "function" || typeof recoverPayout !== "function") {
    throw new Error("Payout submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessPayoutPayload,
    signal?: AbortSignal,
  ): Promise<PayoutProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      mode: payload.mode,
      payout_id: payload.payoutId.toLowerCase(),
    };
    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const payout = await lockPayoutById(trx, target);
      signal?.throwIfAborted();
      if (!payout) throw new PayoutError("payout_not_found");
      if (payout.status === "paid" || payout.status === "failed" || payout.status === "canceled") {
        return { kind: "already_final" as const, payoutId: payout.id };
      }
      const claim = await claimPayoutForProcessing(trx, {
        ...target,
        actor: { kind: "system", name: "scheduler" },
      });
      if (claim.claimed) await appendPayoutEvent(trx, claim.payout);
      signal?.throwIfAborted();
      return { kind: "dispatch" as const, claim };
    });

    signal?.throwIfAborted();
    if (prepared.kind === "already_final") {
      return { payoutId: prepared.payoutId, status: "already_final", eventsCreated: 0 };
    }
    const { claim } = prepared;
    const result = claim.claimed
      ? await submitPayout(claim, signal)
      : await recoverPayout(claim, signal);
    signal?.throwIfAborted();
    if (result === null) throw new PayoutProcessingError("recovery_pending");
    if (
      result.payout_id !== claim.payout.id ||
      result.merchant_id !== claim.payout.merchant_id ||
      result.mode !== claim.payout.mode ||
      result.payment_provider_id !== claim.payout.payment_provider_id ||
      result.bank_account_id !== claim.payout.bank_account_id ||
      result.amount_minor !== claim.payout.amount_minor ||
      result.currency !== claim.payout.currency ||
      !["pending", "paid", "failed"].includes(result.status)
    ) {
      throw new PayoutProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const input = {
        ...target,
        payment_provider_id: result.payment_provider_id,
        provider_transfer_reference: result.provider_transfer_reference,
        amount_minor: result.amount_minor,
        currency: result.currency,
        actor: { kind: "system" as const, name: "scheduler" as const },
      };
      const submission = await recordPayoutSubmission(trx, input);
      if (result.status === "pending") {
        signal?.throwIfAborted();
        return { payout: submission.payout, changed: false };
      }
      const outcome =
        result.status === "paid"
          ? await confirmPayoutPaid(trx, { ...input, paid_at: result.paid_at })
          : await confirmPayoutFailed(trx, { ...input, failure_code: result.failure_code });
      if (!outcome.replayed) await appendPayoutEvent(trx, outcome.payout);
      signal?.throwIfAborted();
      return { payout: outcome.payout, changed: !outcome.replayed };
    });

    return {
      payoutId: recorded.payout.id,
      status:
        recorded.payout.status === "paid"
          ? "paid"
          : recorded.payout.status === "failed"
            ? "failed"
            : recorded.payout.status === "processing"
              ? "pending"
              : "already_final",
      eventsCreated: Number(claim.claimed) + Number(recorded.changed),
    };
  }

  return { process };
}
