import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { WalletLedgerAccounts } from "../ledger-accounts/types.js";

export type Wallet = Selectable<Database["wallets"]>;

export type WalletTierLimits = Selectable<Database["wallet_tier_limits"]>;

export type WalletScope = Pick<Wallet, "merchant_id" | "currency">;

export interface WalletTarget extends WalletScope {
  wallet_id: string;
}

export interface ProvisionWalletInput {
  merchant_id: string;
  payment_provider_id: number;
  currency: "MAD";
}

interface ProvisionedWalletBase {
  wallet: Wallet;
  accounts: WalletLedgerAccounts;
}

export type ProvisionedWallet = ProvisionedWalletBase &
  ({ created: true; verification_id: string } | { created: false });

export type WalletBalance = Wallet & {
  available_minor: bigint;
  pending_minor: bigint;
  reserved_minor: bigint;
  pots_minor: bigint;
  earmarked_minor: bigint;
  free_to_pay_out_minor: bigint;
  earmarks_overallocated: boolean;
};

export interface ListMerchantWalletsInput {
  merchant_id: string;
  limit?: number;
  after_wallet_id?: string;
}

export interface WalletPage {
  items: Wallet[];
  next_cursor: string | null;
}
