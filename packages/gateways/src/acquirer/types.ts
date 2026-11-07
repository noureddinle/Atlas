import type { Minor } from "@software/shared/money";
import type { PaymentStatus } from "@software/shared/payments";

export interface CreatePaymentInput {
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
  acquirerTxnId: string | null;
  raw: string;
}
export interface RefundInput {
  orderRef: string;
  amountMinor: Minor;
}
export interface RefundResult {
  status: "pending" | "succeeded" | "failed";
  acquirerRef: string;
}
export interface AcquirerGateway {
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyCallback(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<CallbackResult>;
  refund(input: RefundInput): Promise<RefundResult>;
}
