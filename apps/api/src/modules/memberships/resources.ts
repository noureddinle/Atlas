import {
  type DatabaseClient,
  findMerchantMemberDetails,
  type MembershipDetails,
} from "@software/db";
import { AppError } from "@software/shared";

export async function loadMembership(
  db: DatabaseClient,
  merchantId: string,
  userId: string,
): Promise<MembershipDetails> {
  const member = await findMerchantMemberDetails(db, merchantId, userId);

  if (!member) {
    throw new AppError("not_found", "Member not found.");
  }

  return member;
}
