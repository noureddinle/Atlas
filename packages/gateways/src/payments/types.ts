import type { PaymentCallbackVerification } from "@software/contract";
import type { Minor } from "@software/shared";

export interface CreatePaymentInput {
  /** Stable across creation and recovery. */
  idempotencyKey: string;
  orderRef: string;
  amountMinor: Minor;
  currency: "MAD";
  successUrl: string;
  cancelUrl: string;
  callbackUrl: string;
}

export interface CreatePaymentResult {
  redirectUrl: string;
  orderRef: string;
  formFields?: Record<string, string>;
}

export type CallbackResult = PaymentCallbackVerification;

export interface RefundInput {
  orderRef: string;
  amountMinor: Minor;
}

export interface RefundResult {
  status: "pending" | "succeeded" | "failed";
  providerRefundReference: string;
}

export interface PaymentGateway {
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;

  /** Recover the same instruction without submitting another charge. */
  recoverPayment?(input: CreatePaymentInput): Promise<CreatePaymentResult | null>;

  /**
   * Authenticate the original UTF-8 body before interpreting payment fields.
   * Return only normalized, document/card-free data.
   * For invalid_payload or unsupported_event, report signatureValid explicitly:
   * true only after successful authentication, false when it was not established.
   */
  verifyCallback(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<CallbackResult>;

  refund(input: RefundInput): Promise<RefundResult>;
}
