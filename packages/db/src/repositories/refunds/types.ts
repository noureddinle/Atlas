import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { refundColumns } from "./columns.js";
export type Refund = Pick<Selectable<Database["refunds"]>, (typeof refundColumns)[number]>;
export interface RefundScope {
  merchant_id: string;
  mode: "test" | "live";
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
