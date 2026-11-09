import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type {
  paymentProviderCallbackColumns,
  paymentProviderCallbackPayloadColumns,
} from "./columns.js";

type CallbackRow = Selectable<Database["payment_provider_callbacks"]>;

export type PaymentProviderCallback = Pick<
  CallbackRow,
  (typeof paymentProviderCallbackColumns)[number]
>;
export type PaymentProviderCallbackPayload = Pick<
  CallbackRow,
  (typeof paymentProviderCallbackPayloadColumns)[number]
>;

/** Lowercase header name → value. Only the headers the adapter needs to verify. */
export type CallbackHeaders = Readonly<Record<string, string>>;

export interface RecordPaymentProviderCallbackInput {
  payment_provider_id: number;
  /**
   * Stable payment provider identity of the notification (e.g. order ref + status + txn id),
   * computed by the gateway adapter AFTER verifying the signature.
   */
  dedupe_key: string;
  /** Verified, document/card-free provider payload. Rejected bodies are hashed and discarded. */
  raw_body: string;
  headers: CallbackHeaders;
  signature_valid: boolean;
}

export interface RecordPaymentProviderCallbackResult {
  callback: PaymentProviderCallback;
  /** True when this notification was already in the inbox (payment provider retry). */
  duplicate: boolean;
  /** For duplicates: whether the stored body is byte-identical to this one. */
  payload_matches: boolean;
}

export interface ClaimPaymentProviderCallbacksInput {
  payment_provider_id?: number;
  limit?: number;
}

export interface CallbackTarget {
  callback_id: bigint;
}

export interface MarkCallbackProcessedInput extends CallbackTarget {
  /** The payment this notification resolved to, if any. Must belong to the same payment provider. */
  payment_id?: string | null;
}

export interface RecordCallbackFailureInput extends CallbackTarget {
  /** Technical code only (e.g. "deadlock", "payment_not_found"). Never a provider message. */
  error_code: string;
}

export interface RejectCallbackInput extends CallbackTarget {
  /** Technical code only (e.g. "unknown_order_ref"). Never a provider message. */
  error_code: string;
}

export interface RequeueCallbackInput extends CallbackTarget {
  actor: AuditActor;
  request_id?: string;
}

export interface ListPaymentProviderCallbacksInput {
  payment_provider_id?: number;
  state: "pending" | "rejected" | "processed";
  limit?: number;
  after_callback_id?: bigint;
}

export interface PaymentProviderCallbackPage {
  items: PaymentProviderCallback[];
  next_cursor: bigint | null;
}

export interface CallbackBacklog {
  pending: bigint;
  oldest_pending_received_at: Date | null;
}
