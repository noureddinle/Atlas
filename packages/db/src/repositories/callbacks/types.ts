import type { PaymentCallbackVerification } from "@software/contract";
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

export interface RecordPaymentProviderCallbackInput {
  payment_provider_id: number;
  payment_id: string;
  raw_body: string;
  verification: PaymentCallbackVerification;
}

export interface RecordPaymentProviderCallbackResult {
  callback: PaymentProviderCallback;
  duplicate: boolean;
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
  payment_id?: string | null;
}

export interface RecordCallbackFailureInput extends CallbackTarget {
  error_code: string;
}

export interface RejectCallbackInput extends CallbackTarget {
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
