import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { payoutColumns } from "./columns.js";

type PayoutRow = Selectable<Database["payouts"]>;
export type Payout = Pick<PayoutRow, (typeof payoutColumns)[number]>;

export interface PayoutScope {
  merchant_id: string;
  mode: PayoutRow["mode"];
}

export interface PayoutTarget extends PayoutScope {
  payout_id: string;
}

export interface RequestPayoutInput extends PayoutScope {
  wallet_id: string;
  bank_account_id: string;
  currency: "MAD";
  amount_minor: bigint;
  fee_minor: bigint;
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
  acquirer_id: number;
  partner_ref: string;
}

export interface PartnerPayoutResultInput extends RecordPayoutSubmissionInput {
  amount_minor: bigint;
  currency: string;
}

export interface ConfirmPayoutPaidInput extends PartnerPayoutResultInput {
  paid_at: Date;
}

export type PayoutFailureCode =
  | "rejected"
  | "invalid_destination"
  | "account_closed"
  | "compliance_rejected"
  | "insufficient_partner_funds"
  | "transfer_failed";

export interface ConfirmPayoutFailedInput extends PartnerPayoutResultInput {
  failure_code: PayoutFailureCode;
}
