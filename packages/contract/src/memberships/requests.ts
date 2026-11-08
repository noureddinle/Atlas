import { z } from "zod";
import { MemberRoleSchema } from "../common/access.js";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";

export const MembershipParamsSchema = MerchantParamsSchema.extend({ userId: UuidSchema });
export type MembershipParams = z.infer<typeof MembershipParamsSchema>;

export const AddMemberBodySchema = z.strictObject({ userId: UuidSchema, role: MemberRoleSchema });
export type AddMemberBody = z.infer<typeof AddMemberBodySchema>;

export const ChangeMemberRoleBodySchema = z.strictObject({
  role: MemberRoleSchema,
  expectedRole: MemberRoleSchema,
});
export type ChangeMemberRoleBody = z.infer<typeof ChangeMemberRoleBodySchema>;

export const RemoveMemberBodySchema = z.strictObject({ expectedRole: MemberRoleSchema });
export type RemoveMemberBody = z.infer<typeof RemoveMemberBodySchema>;
