import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { payoutColumns } from "./columns.js";

type PayoutRow = Selectable<Database["payouts"]>;
export type Payout = Pick<PayoutRow, (typeof payoutColumns)[number]>;

export interface PayoutScope {
  merchant_id: string;
}

export interface PayoutTarget extends PayoutScope {
  payout_id: string;
}

export interface RequestPayoutInput extends PayoutScope {
  /** Main (wallet) or pot account id funding the payout. */
  source_account_id: string;
  recipient_id: string;
  currency: "MAD";
  amount_minor: bigint;
  fee_minor: bigint;
  release_earmarks?: boolean;
  idempotency_key: string;
  actor: AuditActor;
  request_id?: string;
}

export interface CancelPayoutInput extends PayoutTarget {
  actor: AuditActor;
  request_id?: string;
}

export interface PayoutCommandResult {
  payout: Payout;
  replayed: boolean;
}

export interface ListMerchantPayoutsInput extends PayoutScope {
  limit?: number;
  after_payout_id?: string;
}

export interface PayoutPage {
  items: Payout[];
  next_cursor: string | null;
}

export interface PayoutProcessingInput extends PayoutTarget {
  actor: AuditActor;
  request_id?: string;
}

export interface PayoutProcessingResult {
  payout: Payout;
  claimed: boolean;
  provider_idempotency_key: string;
}

export interface RecordPayoutSubmissionInput extends PayoutProcessingInput {
  payment_provider_id: number;
  provider_transfer_reference: string;
}

export interface PaymentProviderPayoutResultInput extends RecordPayoutSubmissionInput {
  amount_minor: bigint;
  currency: string;
}

export interface ConfirmPayoutPaidInput extends PaymentProviderPayoutResultInput {
  paid_at: Date;
}

export type PayoutFailureCode =
  | "rejected"
  | "invalid_destination"
  | "account_closed"
  | "compliance_rejected"
  | "insufficient_payment_provider_funds"
  | "transfer_failed";

export interface ConfirmPayoutFailedInput extends PaymentProviderPayoutResultInput {
  failure_code: PayoutFailureCode;
}
