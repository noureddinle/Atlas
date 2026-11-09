import type { Minor, PaymentStatus } from "@software/shared";

export interface CreatePaymentInput {
  /** Stable for this payment instruction across creation and recovery. */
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
export interface CallbackResult {
  valid: boolean;
  orderRef: string;
  status: Extract<PaymentStatus, "pending" | "succeeded" | "failed" | "canceled">;
  providerTransactionReference: string | null;
  raw: string;
}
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
  /** Lookup/reconstruct the SAME instruction. Must never submit another charge. */
  recoverPayment?(input: CreatePaymentInput): Promise<CreatePaymentResult | null>;
  verifyCallback(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<CallbackResult>;
  refund(input: RefundInput): Promise<RefundResult>;
}
