import { type Membership as MembershipDto, MembershipSchema } from "@atlas/contract";
import type { MembershipDetails } from "@atlas/db";

export function toMembershipDto(member: MembershipDetails): MembershipDto {
  return MembershipSchema.parse({
    merchantId: member.merchant_id,
    userId: member.user_id,
    role: member.role,
    fullName: member.full_name,
    email: member.email,
    createdAt: member.created_at.toISOString(),
  });
}
