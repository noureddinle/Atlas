import type { Payment, PaymentClaimResult, Refund, RefundProcessingResult } from "@atlas/db";
import type { WorkerProcessingOptions } from "../../src/bootstrap/types.js";

export const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
export const at = new Date("2026-11-24T09:00:00.000Z");

export const payment: Payment = {
  id: id(1),
  merchant_id: id(2),
  payment_provider_id: 7,
  provider_account_id: id(3),
  wallet_id: id(4),
  payment_link_id: null,
  invoice_id: null,
  customer_id: null,
  status: "pending",
  amount_minor: 1000n,
  amount_refunded_minor: 0n,
  currency: "MAD",
  order_ref: "recovery-test-payment",
  provider_transaction_reference: "provider-payment-1",
  failure_code: null,
  succeeded_at: null,
  pending_at: at,
  capture_transaction_id: null,
  confirmed_at: null,
  outcome_source: null,
  created_at: at,
  updated_at: at,
  version: 1,
};

export const paymentClaim: PaymentClaimResult = {
  payment,
  claimed: false,
  provider_idempotency_key: `software:payment:${payment.id}`,
};

export const refund: Refund = {
  id: id(5),
  merchant_id: payment.merchant_id,
  payment_id: payment.id,
  payment_provider_id: payment.payment_provider_id,
  wallet_id: payment.wallet_id,
  provider_account_id: payment.provider_account_id,
  amount_minor: 500n,
  currency: "MAD",
  status: "processing",
  provider_refund_reference: null,
  failure_code: null,
  reservation_transaction_id: id(6),
  completion_transaction_id: null,
  processing_started_at: at,
  submitted_at: null,
  succeeded_at: null,
  failed_at: null,
  created_at: at,
  updated_at: at,
};

export const refundClaim: RefundProcessingResult = {
  refund,
  claimed: false,
  provider_idempotency_key: `software:refund:${refund.id}`,
  provider_transaction_reference: "provider-payment-1",
  reason_code: "requested_by_customer",
};

export function moneyProcessingOptions(): Required<
  Pick<WorkerProcessingOptions, "payments" | "payouts" | "refunds">
> {
  async function unexpectedProviderCall(): Promise<never> {
    throw new Error("Registration must not call a provider");
  }
  return {
    payments: { submitPayment: unexpectedProviderCall, recoverPayment: unexpectedProviderCall },
    payouts: { submitPayout: unexpectedProviderCall, recoverPayout: unexpectedProviderCall },
    refunds: { submitRefund: unexpectedProviderCall, recoverRefund: unexpectedProviderCall },
  };
}
