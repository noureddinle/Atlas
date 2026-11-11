import type { ProcessPaymentPayload } from "@software/contract";
import {
  claimPaymentForProcessing,
  lockPaymentById,
  PaymentError,
  withTransaction,
} from "@software/db";
import { PaymentRecoveryPendingError } from "./errors.js";
import { appendPaymentEvent } from "./events.js";
import type { PaymentProcessingResult, PaymentsServiceOptions } from "./types.js";

export function createPaymentsProcessor({
  db,
  submitPayment,
  recoverPayment,
}: PaymentsServiceOptions) {
  if (typeof submitPayment !== "function" || typeof recoverPayment !== "function") {
    throw new Error("Payment submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessPaymentPayload,
    signal?: AbortSignal,
  ): Promise<PaymentProcessingResult> {
    signal?.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId,
      mode: payload.mode,
      payment_id: payload.paymentId,
    };

    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      const payment = await lockPaymentById(trx, target);
      signal?.throwIfAborted();

      if (!payment) {
        throw new PaymentError("payment_not_found");
      }

      if (payment.status !== "created" && payment.status !== "pending") {
        return {
          kind: "already_final" as const,
          paymentId: payment.id,
        };
      }

      const claim = await claimPaymentForProcessing(trx, {
        ...target,
        actor: { kind: "system", name: "scheduler" },
      });

      if (claim.claimed) await appendPaymentEvent(trx, claim.payment);

      signal?.throwIfAborted();

      return { kind: "dispatch" as const, claim };
    });

    signal?.throwIfAborted();

    if (prepared.kind === "already_final") {
      return {
        status: "already_final",
        paymentId: prepared.paymentId,
        eventsCreated: 0,
      };
    }

    const { claim } = prepared;

    if (claim.claimed) {
      await submitPayment(claim, signal);
    } else {
      const recovered = await recoverPayment(claim, signal);

      if (!recovered) {
        throw new PaymentRecoveryPendingError();
      }
    }

    signal?.throwIfAborted();

    return {
      status: claim.claimed ? "submitted" : "recovered",
      paymentId: claim.payment.id,
      eventsCreated: Number(claim.claimed),
    };
  }

  return { process };
}
