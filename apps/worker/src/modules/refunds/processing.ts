import type { ProcessRefundPayload } from "@software/contract";
import {
  claimRefundForProcessing,
  confirmRefundFailed,
  confirmRefundSucceeded,
  findPaymentById,
  lockRefundById,
  RefundError,
  recordRefundSubmission,
  withTransaction,
} from "@software/db";
import { appendPaymentEvent } from "../payments/index.js";
import { RefundProcessingError } from "./errors.js";
import { appendRefundEvent } from "./events.js";
import type { RefundProcessingOutcome, RefundsServiceOptions } from "./types.js";

export function createRefundsProcessor({ db, submitRefund, recoverRefund }: RefundsServiceOptions) {
  if (typeof submitRefund !== "function" || typeof recoverRefund !== "function") {
    throw new Error("Refund submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessRefundPayload,
    signal?: AbortSignal,
  ): Promise<RefundProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      mode: payload.mode,
      refund_id: payload.refundId.toLowerCase(),
    };
    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const refund = await lockRefundById(trx, target);
      signal?.throwIfAborted();
      if (!refund) throw new RefundError("refund_not_found");
      if (["succeeded", "failed", "canceled"].includes(refund.status)) {
        return { kind: "already_final" as const, refundId: refund.id };
      }
      const claim = await claimRefundForProcessing(trx, {
        ...target,
        actor: { kind: "system", name: "scheduler" },
      });
      // Processing is an internal claim/audit; public events start with the
      // existing requested/pending/outcome contracts.
      signal?.throwIfAborted();
      return { kind: "dispatch" as const, claim };
    });

    signal?.throwIfAborted();
    if (prepared.kind === "already_final") {
      return { refundId: prepared.refundId, status: "already_final", eventsCreated: 0 };
    }

    // The claim has committed. Retries recover the same provider instruction.
    const { claim } = prepared;
    const result = claim.claimed
      ? await submitRefund(claim, signal)
      : await recoverRefund(claim, signal);
    signal?.throwIfAborted();
    if (result === null) throw new RefundProcessingError("recovery_pending");
    if (
      result.refund_id !== claim.refund.id ||
      result.merchant_id !== claim.refund.merchant_id ||
      result.mode !== claim.refund.mode ||
      result.payment_id !== claim.refund.payment_id ||
      result.payment_provider_id !== claim.refund.payment_provider_id ||
      result.provider_transaction_reference !== claim.provider_transaction_reference ||
      result.amount_minor !== claim.refund.amount_minor ||
      result.currency !== claim.refund.currency ||
      !["pending", "succeeded", "failed"].includes(result.status)
    ) {
      throw new RefundProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const input = {
        ...target,
        payment_id: result.payment_id,
        payment_provider_id: result.payment_provider_id,
        provider_transaction_reference: result.provider_transaction_reference,
        provider_refund_reference: result.provider_refund_reference,
        amount_minor: result.amount_minor,
        currency: result.currency,
        actor: { kind: "system" as const, name: "scheduler" as const },
      };

      const outcome =
        result.status === "pending"
          ? await recordRefundSubmission(trx, {
              ...input,
              provider_refund_reference: result.provider_refund_reference,
            })
          : result.status === "succeeded"
            ? await confirmRefundSucceeded(trx, {
                ...input,
                provider_refund_reference: result.provider_refund_reference,
                succeeded_at: result.succeeded_at,
              })
            : await confirmRefundFailed(trx, { ...input, failure_code: result.failure_code });

      let eventsCreated = 0;
      if (!outcome.replayed) {
        await appendRefundEvent(trx, outcome.refund);
        eventsCreated += 1;
        if (outcome.refund.status === "succeeded") {
          const payment = await findPaymentById(trx, {
            ...target,
            payment_id: outcome.refund.payment_id,
          });
          if (!payment) throw new RefundError("payment_not_eligible");
          await appendPaymentEvent(trx, payment);
          eventsCreated += 1;
        }
      }
      signal?.throwIfAborted();
      return { refund: outcome.refund, eventsCreated };
    });

    return {
      refundId: recorded.refund.id,
      status:
        recorded.refund.status === "succeeded"
          ? "succeeded"
          : recorded.refund.status === "failed"
            ? "failed"
            : recorded.refund.status === "pending" || recorded.refund.status === "processing"
              ? "pending"
              : "already_final",
      eventsCreated: recorded.eventsCreated,
    };
  }

  return { process };
}
