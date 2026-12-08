import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor, AuditMetadata } from "../audit-logs/types.js";
import type { refundColumns } from "./columns.js";

export type Refund = Pick<Selectable<Database["refunds"]>, (typeof refundColumns)[number]>;

export interface RefundScope {
  merchant_id: string;
}

export interface RefundTarget extends RefundScope {
  refund_id: string;
}

export type RefundReasonCode = "requested_by_customer" | "duplicate" | "fraudulent";

export interface RequestRefundInput extends RefundScope {
  payment_id: string;
  amount_minor: bigint;
  currency: "MAD";
  reason_code: RefundReasonCode;
  idempotency_key: string;
  actor: AuditActor;
  request_id?: string;
  chat_action?: NonNullable<AuditMetadata["chat_action"]>;
}

export interface CancelRefundInput extends RefundTarget {
  actor: AuditActor;
  request_id?: string;
}

export interface RefundCommandResult {
  refund: Refund;
  replayed: boolean;
}

export interface ListMerchantRefundsInput extends RefundScope {
  limit?: number;
  after_refund_id?: string;
  payment_id?: string;
}

export interface RefundPage {
  items: Refund[];
  next_cursor: string | null;
}

export interface RefundProcessingInput extends RefundTarget {
  actor: AuditActor;
  request_id?: string;
}

export interface RefundProcessingResult {
  refund: Refund;
  claimed: boolean;
  provider_idempotency_key: string;
  provider_transaction_reference: string;
  reason_code: RefundReasonCode;
}

// Authenticated, normalized provider results bound to the original payment.
export interface PaymentProviderRefundResultInput extends RefundProcessingInput {
  payment_id: string;
  payment_provider_id: number;
  provider_transaction_reference: string;
  provider_refund_reference: string | null;
  amount_minor: bigint;
  currency: string;
}

export interface RecordRefundSubmissionInput extends PaymentProviderRefundResultInput {
  provider_refund_reference: string;
}

export interface ConfirmRefundSucceededInput extends RecordRefundSubmissionInput {
  succeeded_at: Date;
}

export type RefundFailureCode =
  | "provider_rejected"
  | "payment_not_refundable"
  | "refund_window_expired"
  | "compliance_rejected";

// Definitive rejection only. Unknown outcomes retain their reservation.
export interface ConfirmRefundFailedInput extends PaymentProviderRefundResultInput {
  failure_code: RefundFailureCode;
}
