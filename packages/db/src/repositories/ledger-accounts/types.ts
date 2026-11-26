import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type LedgerAccount = Selectable<Database["ledger_accounts"]>;

export type WalletAccountType = "merchant_available" | "merchant_pending" | "merchant_reserved";

export type PlatformAccountType = Exclude<
  LedgerAccount["type"],
  WalletAccountType | "merchant_pot"
>;

export interface WalletLedgerAccountScope {
  merchant_id: string;
  wallet_id: string;
  currency: string;
}

export interface PlatformLedgerAccountScope {
  currency: string;
  account_type: PlatformAccountType;
}

export interface WalletLedgerAccounts {
  available: LedgerAccount;
  pending: LedgerAccount;
  reserved: LedgerAccount;
}
