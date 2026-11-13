import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { providerAccountColumns } from "./columns.js";

type AccountRow = Selectable<Database["provider_accounts"]>;

export type ProviderAccount = Pick<AccountRow, (typeof providerAccountColumns)[number]>;

export type ProviderAccountCredentials = ProviderAccount &
  Pick<AccountRow, "credentials_encrypted">;

export type ProviderAccountScope = Pick<AccountRow, "merchant_id" | "payment_provider_id" | "mode">;

export type CreateProviderAccountInput = ProviderAccountScope &
  Pick<AccountRow, "external_merchant_id"> &
  Partial<Pick<AccountRow, "credentials_encrypted">>;

export interface ChangeProviderAccountStatusInput extends ProviderAccountScope {
  expected_active: boolean;
  active: boolean;
}

export interface RotateProviderAccountCredentialsInput extends ProviderAccountScope {
  expected_credentials_encrypted: Buffer | null;
  credentials_encrypted: Buffer;
}

export interface ListProviderAccountsInput {
  merchant_id: string;
  mode: AccountRow["mode"];
  include_inactive?: boolean;
  limit?: number;
  after_account_id?: string;
}

export interface ProviderAccountPage {
  items: ProviderAccount[];
  next_cursor: string | null;
}
