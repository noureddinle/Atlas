import {
  type PaymentCallbackVerification,
  PaymentCallbackVerificationSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
  findPaymentForCallback,
  type Payment,
  recordPaymentProviderCallback,
  withTransaction,
} from "@software/db";
import type { PaymentGateway } from "@software/gateways";
import { AppError } from "@software/shared";
import { assertCallbackBody, parseCallbackPaymentId } from "./validation.js";

export interface PaymentCallbackReceiptsOptions {
  db: DatabaseClient;
  resolveGateway(payment: Payment): Promise<PaymentGateway>;
  enqueueProcessing(trx: DatabaseTransaction): Promise<void>;
}

export function createPaymentCallbackReceipts({
  db,
  resolveGateway,
  enqueueProcessing,
}: PaymentCallbackReceiptsOptions) {
  async function receive(
    paymentId: string,
    rawBody: Buffer,
    headers: Parameters<PaymentGateway["verifyCallback"]>[1],
  ) {
    const identifier = parseCallbackPaymentId(paymentId);

    assertCallbackBody(rawBody);

    const payment = await findPaymentForCallback(db, identifier);

    if (!payment) {
      throw new AppError("not_found", "Callback payment not found.");
    }

    if (payment.merchant_payment_provider_account_id === null) {
      throw new AppError("service_unavailable", "Payment callback routing is unavailable.");
    }

    const originalBody = rawBody.toString("utf8");
    let result: PaymentCallbackVerification;

    try {
      const gateway = await resolveGateway(payment);

      result = await gateway.verifyCallback(originalBody, headers);
    } catch {
      throw new AppError(
        "service_unavailable",
        "Callback verification is temporarily unavailable.",
      );
    }

    const parsed = PaymentCallbackVerificationSchema.safeParse(result);

    if (!parsed.success) {
      throw new AppError("gateway_error", "Payment provider returned an invalid callback result.");
    }

    let verification = parsed.data;

    if (verification.kind === "verified" && verification.callback.orderRef !== payment.order_ref) {
      verification = { kind: "invalid_payload", signatureValid: true };
    }

    const stored = await withTransaction(db, async (trx) => {
      const stored = await recordPaymentProviderCallback(trx, {
        payment_provider_id: payment.payment_provider_id,
        payment_id: payment.id,
        raw_body: originalBody,
        verification,
      });

      if (stored.duplicate && !stored.payload_matches) {
        throw new AppError("conflict", "Callback identity has conflicting payment data.");
      }

      if (verification.kind === "verified" && !stored.duplicate) {
        await enqueueProcessing(trx);
      }

      return stored;
    });

    return {
      callbackId: stored.callback.id.toString(),
      outcome: verification.kind,
      duplicate: stored.duplicate,
    };
  }

  return { receive };
}

export type PaymentCallbackReceipts = ReturnType<typeof createPaymentCallbackReceipts>;
