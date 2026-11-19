import { type Account, type AccountTarget, type DatabaseClient, findAccountById } from "@atlas/db";
import { AppError } from "@atlas/shared";

export async function loadAccount(db: DatabaseClient, target: AccountTarget): Promise<Account> {
  const account = await findAccountById(db, target);

  if (!account) {
    throw new AppError("not_found", "Bank account not found.");
  }

  return account;
}
