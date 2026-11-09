import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { merchantPaymentProviderAccountColumns } from "./columns.js";

type AccountRow = Selectable<Database["merchant_payment_provider_accounts"]>;

export type MerchantPaymentProviderAccount = Pick<
  AccountRow,
  (typeof merchantPaymentProviderAccountColumns)[number]
>;

export type MerchantPaymentProviderCredentials = MerchantPaymentProviderAccount &
  Pick<AccountRow, "credentials_encrypted">;

export type MerchantPaymentProviderScope = Pick<
  AccountRow,
  "merchant_id" | "payment_provider_id" | "mode"
>;

export type CreateMerchantPaymentProviderAccountInput = MerchantPaymentProviderScope &
  Pick<AccountRow, "external_merchant_id"> &
  Partial<Pick<AccountRow, "credentials_encrypted">>;

export interface ChangeMerchantPaymentProviderStatusInput extends MerchantPaymentProviderScope {
  expected_active: boolean;
  active: boolean;
}

export interface RotateMerchantPaymentProviderCredentialsInput
  extends MerchantPaymentProviderScope {
  expected_credentials_encrypted: Buffer | null;
  credentials_encrypted: Buffer;
}

export interface ListMerchantPaymentProviderAccountsInput {
  merchant_id: string;
  mode: AccountRow["mode"];
  include_inactive?: boolean;
  limit?: number;
  after_account_id?: string;
}

export interface MerchantPaymentProviderPage {
  items: MerchantPaymentProviderAccount[];
  next_cursor: string | null;
}
