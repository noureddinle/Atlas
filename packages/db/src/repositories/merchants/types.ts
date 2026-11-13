import type { MerchantVatStatus } from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { merchantColumns } from "./columns.js";

type MerchantRow = Selectable<Database["merchants"]>;

export type Merchant = Pick<MerchantRow, (typeof merchantColumns)[number]>;

export type MerchantStatus = MerchantRow["status"];

export type CreateMerchantInput = Pick<MerchantRow, "type" | "legal_name" | "display_name"> &
  Partial<Pick<MerchantRow, "ice" | "rc_number" | "ae_number" | "activity" | "city" | "logo_url">>;

export type MerchantTaxProfileInput = Pick<
  MerchantRow,
  "identifiant_fiscal" | "vat_exemption_reason" | "vat_exemption_reference"
> & {
  vat_status: MerchantVatStatus;
};

export type UpdateMerchantProfileInput = Partial<
  Pick<MerchantRow, "display_name" | "activity" | "city" | "logo_url">
> & {
  tax_profile?: MerchantTaxProfileInput;
};

export type UpdateMerchantDraftInput = UpdateMerchantProfileInput &
  Partial<Pick<MerchantRow, "legal_name" | "ice" | "rc_number" | "ae_number">>;

export interface ChangeMerchantStatusInput {
  merchant_id: string;
  expected_status: MerchantStatus;
  status: MerchantStatus;
}

export type MerchantForUser = Merchant & {
  membership_role: Selectable<Database["merchant_members"]>["role"];
};

export interface ListUserMerchantsInput {
  user_id: string;
  limit?: number;
  after_merchant_id?: string;
}

export interface MerchantPage {
  items: MerchantForUser[];
  next_cursor: string | null;
}

export type MerchantTaxSettings = Pick<
  Selectable<Database["merchant_tax_settings"]>,
  "merchant_id" | "mode" | "default_tax_rate_id"
>;

export type MerchantTaxSettingsScope = Pick<MerchantTaxSettings, "merchant_id" | "mode">;

export interface UpdateMerchantTaxSettingsInput extends MerchantTaxSettingsScope {
  default_tax_rate_id: MerchantTaxSettings["default_tax_rate_id"];
}
