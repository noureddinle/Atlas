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
