import type { MemberRole } from "@software/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
  findMerchantForUser,
  findMerchantMember,
  findUserById,
  lockMerchantById,
  lockUserForAuthorization,
  type MerchantForUser,
  type User,
} from "@software/db";
import { AppError } from "@software/shared";

function assertVerifiedUser(user: User | undefined): User {
  if (!user || user.disabled_at !== null) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  if (user.email_verified_at === null) {
    throw new AppError(
      "forbidden",
      "Verify your email before managing merchants.",
    );
  }

  return user;
}

function assertRole(
  role: MemberRole,
  allowedRoles: readonly MemberRole[],
): void {
  if (!allowedRoles.includes(role)) {
    throw new AppError(
      "forbidden",
      "Your merchant role does not permit this operation.",
    );
  }
}

export async function requireVerifiedUser(
  db: DatabaseClient,
  userId: string,
): Promise<User> {
  return assertVerifiedUser(await findUserById(db, userId));
}

export async function lockVerifiedUser(
  trx: DatabaseTransaction,
  userId: string,
): Promise<User> {
  return assertVerifiedUser(
    await lockUserForAuthorization(trx, userId),
  );
}

export async function requireMerchantAccess(
  db: DatabaseClient,
  userId: string,
  merchantId: string,
  roles: readonly MemberRole[],
): Promise<MerchantForUser> {
  await requireVerifiedUser(db, userId);

  const merchant = await findMerchantForUser(
    db,
    merchantId,
    userId,
  );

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

  const membership = merchant
    ? await findMerchantMember(trx, merchantId, userId)
    : undefined;

  if (!merchant || !membership) {
    throw new AppError("not_found", "Merchant not found.");
  }

  assertRole(membership.role, roles);

  return {
    ...merchant,
    membership_role: membership.role,
  };
}