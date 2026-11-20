import {
  type DatabaseClient,
  type DatabaseTransaction,
  findUserById,
  lockUserForAuthorization,
  type User,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

function assertVerifiedUser(user: User | undefined): User {
  if (!user || user.disabled_at !== null) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  if (user.email_verified_at === null) {
    throw new AppError("forbidden", "Verify your email before managing merchants.");
  }

  return user;
}

export async function requireVerifiedUser(db: DatabaseClient, userId: string): Promise<User> {
  return assertVerifiedUser(await findUserById(db, userId));
}

export async function lockVerifiedUser(trx: DatabaseTransaction, userId: string): Promise<User> {
  return assertVerifiedUser(await lockUserForAuthorization(trx, userId));
}
