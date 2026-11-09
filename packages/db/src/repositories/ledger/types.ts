import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { WalletTarget } from "../wallets/types.js";
import type { ledgerTransactionColumns } from "./columns.js";

type TransactionRow = Selectable<Database["ledger_transactions"]>;

export type LedgerTransaction = Pick<TransactionRow, (typeof ledgerTransactionColumns)[number]> & {
  merchant_id: string;
};

export type LedgerEntry = Selectable<Database["ledger_entries"]>;

export interface LedgerScope {
  merchant_id: string;
  mode: TransactionRow["mode"];
}

export interface LedgerTransactionTarget extends LedgerScope {
  transaction_id: string;
}

export type LedgerEntryInput = Pick<
  LedgerEntry,
  "account_id" | "direction" | "amount_minor" | "currency"
>;

export interface PostLedgerTransactionInput extends LedgerScope {
  type: TransactionRow["type"];
  idempotency_key: string;
  actor: AuditActor;
  reason: string;
  entries: readonly LedgerEntryInput[];
  payment_id?: string | null;
  payout_id?: string | null;
  refund_id?: string | null;
  request_id?: string;
}

export interface ReverseLedgerTransactionInput extends LedgerTransactionTarget {
  idempotency_key: string;
  actor: AuditActor;
  reason: string;
  request_id?: string;
}

export interface LedgerPostingResult {
  transaction: LedgerTransaction;
  entries: LedgerEntry[];
  replayed: boolean;
}

export interface ListMerchantLedgerTransactionsInput extends LedgerScope {
  limit?: number;
  after_transaction_id?: string;
}

export interface LedgerTransactionPage {
  items: LedgerTransaction[];
  next_cursor: string | null;
}

export type WalletLedgerBucket =
  | "pending"
  | "available"
  | "reserved";

export type WalletLedgerEntry = Pick<
  LedgerEntry,
  | "id"
  | "transaction_id"
  | "direction"
  | "amount_minor"
  | "currency"
  | "created_at"
> & {
  wallet_id: string;
  bucket: WalletLedgerBucket;
};

export interface WalletLedgerEntryTarget extends WalletTarget {
  entry_id: bigint;
}

export interface ListWalletLedgerEntriesInput extends WalletTarget {
  limit?: number;
  after_entry_id?: bigint;
}

export interface WalletLedgerEntryPage {
  items: WalletLedgerEntry[];
  next_cursor: bigint | null;
}