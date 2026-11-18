import { chatContract } from "@software/contract";
import type { DatabaseClient, StoredChatRun } from "@software/db";
import { findActiveUserSessionById, findMerchantForUser, findUserById } from "@software/db";
import { AppError } from "@software/shared";

export async function authorizeChatRun(db: DatabaseClient, run: StoredChatRun): Promise<void> {
  const [user, session, merchant] = await Promise.all([
    findUserById(db, run.user_id),
    findActiveUserSessionById(db, run.user_id, run.session_id),
    findMerchantForUser(db, run.merchant_id, run.user_id),
  ]);
  const roles: readonly string[] = chatContract.createRun.config.access.roles;
  if (
    !user ||
    user.disabled_at !== null ||
    user.email_verified_at === null ||
    !session ||
    !merchant ||
    !roles.includes(merchant.membership_role)
  ) {
    throw new AppError("forbidden", "Chat access is no longer available.");
  }
}
