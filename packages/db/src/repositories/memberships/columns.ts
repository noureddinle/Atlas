import type { Database } from "../../client/types.js";

export const membershipColumns = [
  "merchant_id",
  "user_id",
  "role",
  "created_at",
] as const satisfies readonly (keyof Database["merchant_members"])[];

export const qualifiedMembershipColumns = membershipColumns.map(
  (column) => `merchant_members.${column}` as const,
);
