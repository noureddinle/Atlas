export interface AccountScope {
  merchant_id: string;
}

export interface AccountTarget extends AccountScope {
  account_id: string;
}

/** A Main account is its wallet (pot_id null); a pot account is one pot in it. */
export interface AccountRoute {
  wallet_id: string;
  pot_id: string | null;
}

export type AccountKind = "main" | "pot";

/** Main reuses the wallet lifecycle; pots keep their opening and closing lifecycle. */
export type AccountStatus = "opening" | "active" | "frozen" | "closing" | "closed" | "failed";

export interface Account {
  id: string;
  kind: AccountKind;
  merchant_id: string;
  /** The Main account id (wallet id) this account belongs to. */
  wallet_id: string;
  business_account_id: string | null;
  currency: string;
  name: string | null;
  status: AccountStatus;
  target_amount_minor: bigint | null;
  rib_last4: string | null;
  closed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface AccountBalance {
  account: Account;
  /** The account's own ledger balance available for new outgoing money. */
  available_minor: bigint;
  /** Captured card funds not yet settled; Main accounts only. */
  pending_minor: bigint;
  /** Held for unfinished transfers and payouts sourced from this account. */
  reserved_minor: bigint;
}

export interface ListAccountsInput extends AccountScope {
  kind?: AccountKind;
  limit?: number;
  after_account_id?: string;
}

export interface AccountPage {
  items: Account[];
  next_cursor: string | null;
}
