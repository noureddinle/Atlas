import type { MemberRole } from "@atlas/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
  findMerchantForUser,
  findMerchantMember,
  lockMerchantById,
  type MerchantForUser,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { lockVerifiedUser, requireVerifiedUser } from "../../auth/identity/index.js";

function assertRole(role: MemberRole, allowedRoles: readonly MemberRole[]): void {
  if (!allowedRoles.includes(role)) {
    throw new AppError("forbidden", "Your merchant role does not permit this operation.");
  }
}

export async function requireMerchantAccess(
  db: DatabaseClient,
  userId: string,
  merchantId: string,
  roles: readonly MemberRole[],
): Promise<MerchantForUser> {
  await requireVerifiedUser(db, userId);

  const merchant = await findMerchantForUser(db, merchantId, userId);

  if (!merchant) {
    throw new AppError("not_found", "Merchant not found.");
  }

  assertRole(merchant.membership_role, roles);

  return merchant;
}

export async function lockMerchantAccess(
  trx: DatabaseTransaction,
  userId: string,
  merchantId: string,
  roles: readonly MemberRole[],
): Promise<MerchantForUser> {
  const merchant = await lockMerchantById(trx, merchantId);

  await lockVerifiedUser(trx, userId);

  const membership = merchant ? await findMerchantMember(trx, merchantId, userId) : undefined;

  if (!merchant || !membership) {
    throw new AppError("not_found", "Merchant not found.");
  }

  assertRole(membership.role, roles);

  return {
    ...merchant,
    membership_role: membership.role,
  };
}
