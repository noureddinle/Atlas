import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { merchantAcquirerAccountColumns } from "./columns.js";

type AccountRow = Selectable<Database["merchant_acquirer_accounts"]>;

export type MerchantAcquirerAccount = Pick<
  AccountRow,
  (typeof merchantAcquirerAccountColumns)[number]
>;

export type MerchantAcquirerCredentials = MerchantAcquirerAccount &
  Pick<AccountRow, "credentials_encrypted">;

export type MerchantAcquirerScope = Pick<AccountRow, "merchant_id" | "acquirer_id" | "mode">;

export type CreateMerchantAcquirerAccountInput = MerchantAcquirerScope &
  Pick<AccountRow, "external_merchant_id"> &
  Partial<Pick<AccountRow, "credentials_encrypted">>;

export interface ChangeMerchantAcquirerStatusInput extends MerchantAcquirerScope {
  expected_active: boolean;
  active: boolean;
}

export interface RotateMerchantAcquirerCredentialsInput extends MerchantAcquirerScope {
  expected_credentials_encrypted: Buffer | null;
  credentials_encrypted: Buffer;
}

export interface ListMerchantAcquirerAccountsInput {
  merchant_id: string;
  mode: AccountRow["mode"];
  include_inactive?: boolean;
  limit?: number;
  after_account_id?: string;
}

export interface MerchantAcquirerPage {
  items: MerchantAcquirerAccount[];
  next_cursor: string | null;
}
