import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { accountColumns } from "./columns.js";

type AccountRow = Selectable<Database["accounts"]>;

export type Account = Pick<AccountRow, (typeof accountColumns)[number]>;

export type AccountCredentials = Account & Pick<AccountRow, "rib_encrypted">;

export interface AccountTarget {
  merchant_id: string;
  account_id: string;
}

export type CreateAccountInput = Pick<
  AccountRow,
  "merchant_id" | "holder_name" | "rib_encrypted" | "rib_last4"
> &
  Partial<Pick<AccountRow, "id" | "bank_name">>;

export interface BankPayoutScope {
  merchant_id: string;
  payment_provider_id: number;
  mode: Selectable<Database["account_verifications"]>["mode"];
}

export type BankPayoutTarget = BankPayoutScope & AccountTarget;

export type EligibleAccount = Account & { account_verification_id: string };

export interface ListMerchantAccountsInput {
  merchant_id: string;
  include_disabled?: boolean;
  limit?: number;
  after_account_id?: string;
}

export interface AccountPage {
  items: Account[];
  next_cursor: string | null;
}
