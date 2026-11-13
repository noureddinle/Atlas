import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { paymentColumns, paymentEventColumns } from "./columns.js";

type PaymentRow = Selectable<Database["payments"]>;
export type Payment = Pick<PaymentRow, (typeof paymentColumns)[number]>;
export type PaymentEvent = Pick<
  Selectable<Database["payment_events"]>,
  (typeof paymentEventColumns)[number]
>;
export interface PaymentScope {
  merchant_id: string;
  mode: PaymentRow["mode"];
}
export interface PaymentTarget extends PaymentScope {
  payment_id: string;
}
export interface CreatePaymentInput extends PaymentScope {
  /** Internal checkout binding. Never accepted from a public payment request. */
  checkout_session_id?: string;
  /** Server-resolved invoice origin; checkout is required for new invoice payments. */
  invoice_id?: string;
  wallet_id: string;
  amount_minor: bigint;
  currency: "MAD";
  customer_id?: string;
  payment_link_id?: string;
  idempotency_key: string;
  actor: AuditActor;
  request_id?: string;
}
export interface PaymentCommandResult {
  payment: Payment;
  replayed: boolean;
}
export interface ClaimPaymentInput extends PaymentTarget {
  actor: AuditActor;
  request_id?: string;
}
export interface PaymentClaimResult {
  payment: Payment;
  claimed: boolean;
  provider_idempotency_key: string;
}
export interface PaymentOrderReference extends PaymentScope {
  payment_provider_id: number;
  order_ref: string;
}
export interface ListMerchantPaymentsInput extends PaymentScope {
  limit?: number;
  after_payment_id?: string;
}
export interface PaymentPage {
  items: Payment[];
  next_cursor: string | null;
}
export interface ListPaymentEventsInput extends PaymentTarget {
  limit?: number;
  after_event_id?: bigint;
}
export interface PaymentEventPage {
  items: PaymentEvent[];
  next_cursor: bigint | null;
}

export type PaymentOutcomeSource = "payment_provider_callback" | "reconciliation";
export interface ProviderPaymentOutcomeInput extends ClaimPaymentInput {
  payment_provider_id: number;
  order_ref: string;
  provider_transaction_reference: string | null;
  amount_minor: bigint;
  currency: string;
  source: PaymentOutcomeSource;
}
export interface ConfirmPaymentSucceededInput extends ProviderPaymentOutcomeInput {
  succeeded_at: Date;
}
export type PaymentFailureCode =
  | "declined"
  | "insufficient_funds"
  | "authentication_failed"
  | "expired"
  | "provider_rejected";
export type PaymentCancellationCode = "customer_canceled" | "provider_canceled";
export interface ConfirmPaymentFailedInput extends ProviderPaymentOutcomeInput {
  failure_code: PaymentFailureCode;
}
export interface ConfirmPaymentCanceledInput extends ProviderPaymentOutcomeInput {
  failure_code: PaymentCancellationCode;
}
