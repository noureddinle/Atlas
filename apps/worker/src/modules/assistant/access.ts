import { assistantContract } from "@software/contract";
import type { DatabaseClient, StoredAssistantJob } from "@software/db";
import { findActiveUserSessionById, findMerchantForUser, findUserById } from "@software/db";
import { AppError } from "@software/shared";

export async function authorizeAssistantJob(
  db: DatabaseClient,
  job: StoredAssistantJob,
): Promise<void> {
  const [user, session, merchant] = await Promise.all([
    findUserById(db, job.user_id),
    findActiveUserSessionById(db, job.user_id, job.session_id),
    findMerchantForUser(db, job.merchant_id, job.user_id),
  ]);
  const roles: readonly string[] = assistantContract.createJob.config.access.roles;
  if (
    !user ||
    user.disabled_at !== null ||
    user.email_verified_at === null ||
    !session ||
    !merchant ||
    !roles.includes(merchant.membership_role)
  ) {
    throw new AppError("forbidden", "Assistant access is no longer available.");
  }
}
