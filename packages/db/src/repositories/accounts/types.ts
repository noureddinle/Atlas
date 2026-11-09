import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { bankAccountColumns } from "./columns.js";

type BankAccountRow = Selectable<Database["bank_accounts"]>;

export type BankAccount = Pick<BankAccountRow, (typeof bankAccountColumns)[number]>;

export type BankAccountCredentials = BankAccount & Pick<BankAccountRow, "rib_encrypted">;

export interface BankAccountTarget {
  merchant_id: string;
  bank_account_id: string;
}

export type CreateBankAccountInput = Pick<
  BankAccountRow,
  "merchant_id" | "holder_name" | "rib_encrypted" | "rib_last4"
> &
  Partial<Pick<BankAccountRow, "id" | "bank_name">>;

export interface BankPayoutScope {
  merchant_id: string;
  payment_provider_id: number;
  mode: Selectable<Database["bank_account_verifications"]>["mode"];
}

export type BankPayoutTarget = BankPayoutScope & BankAccountTarget;

export type EligibleBankAccount = BankAccount & { bank_verification_id: string };

export interface ListMerchantBankAccountsInput {
  merchant_id: string;
  include_disabled?: boolean;
  limit?: number;
  after_bank_account_id?: string;
}

export interface BankAccountPage {
  items: BankAccount[];
  next_cursor: string | null;
}
