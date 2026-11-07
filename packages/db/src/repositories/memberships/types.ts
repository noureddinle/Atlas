import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type Membership = Selectable<Database["merchant_members"]>;

export type MemberRole = Membership["role"];

export type MembershipDetails = Membership &
  Pick<Selectable<Database["users"]>, "email" | "full_name" | "disabled_at">;

export type AddMerchantMemberInput = Pick<Membership, "merchant_id" | "user_id" | "role">;

export interface ChangeMerchantMemberRoleInput extends AddMerchantMemberInput {
  expected_role: MemberRole;
}

export interface RemoveMerchantMemberInput {
  merchant_id: string;
  user_id: string;
  expected_role: MemberRole;
}

export interface ListMerchantMembersInput {
  merchant_id: string;
  limit?: number;
  after_user_id?: string;
}

export interface MembershipPage {
  items: MembershipDetails[];
  next_cursor: string | null;
}
