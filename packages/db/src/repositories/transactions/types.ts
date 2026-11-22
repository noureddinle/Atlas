import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

type PaymentRow = Selectable<Database["payments"]>;
type RefundRow = Selectable<Database["refunds"]>;
type PayoutRow = Selectable<Database["payouts"]>;

export interface TransactionScope {
  merchant_id: string;
  mode: PaymentRow["mode"];
}

interface TransactionBase extends TransactionScope {
  resource_id: string;
  wallet_id: string;
  amount_minor: bigint;
  currency: string;
  created_at: Date;
  updated_at: Date;
}

export type MerchantTransaction =
  | (TransactionBase & {
      kind: "payment";
      direction: "incoming";
      status: PaymentRow["status"];
      fee_minor: null;
      related_payment_id: null;
    })
  | (TransactionBase & {
      kind: "refund";
      direction: "outgoing";
      status: RefundRow["status"];
      fee_minor: null;
      related_payment_id: string;
    })
  | (TransactionBase & {
      kind: "payout";
      direction: "outgoing";
      status: PayoutRow["status"];
      fee_minor: PayoutRow["fee_minor"];
      related_payment_id: null;
    });

export interface TransactionTarget extends TransactionScope {
  kind: MerchantTransaction["kind"];
  resource_id: string;
}

export type TransactionCursor = Pick<
  TransactionTarget,
  "kind" | "resource_id"
>;

export interface ListMerchantTransactionsInput extends TransactionScope {
  kind?: MerchantTransaction["kind"];
  wallet_id?: string;
  status?: MerchantTransaction["status"];
  created_from?: Date;
  created_before?: Date;
  limit?: number;
  after?: TransactionCursor;
}

export interface MerchantTransactionPage {
  items: MerchantTransaction[];
  next_cursor: TransactionCursor | null;
}