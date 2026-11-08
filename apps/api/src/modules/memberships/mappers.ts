import {
  type Membership as MembershipDto,
  MembershipSchema,
} from "@software/contract";
import type { MembershipDetails } from "@software/db";

export function toMembershipDto(
  member: MembershipDetails,
): MembershipDto {
  return MembershipSchema.parse({
    merchantId: member.merchant_id,
    userId: member.user_id,
    role: member.role,
    fullName: member.full_name,
    email: member.email,
    createdAt: member.created_at.toISOString(),
  });
}