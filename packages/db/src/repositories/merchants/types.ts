import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { merchantColumns } from "./columns.js";

type MerchantRow = Selectable<Database["merchants"]>;

export type Merchant = Pick<MerchantRow, (typeof merchantColumns)[number]>;

export type MerchantStatus = MerchantRow["status"];

export type CreateMerchantInput = Pick<MerchantRow, "type" | "legal_name" | "display_name"> &
  Partial<Pick<MerchantRow, "ice" | "rc_number" | "ae_number" | "activity" | "city" | "logo_url">>;

export type UpdateMerchantProfileInput = Partial<
  Pick<MerchantRow, "display_name" | "activity" | "city" | "logo_url">
>;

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
