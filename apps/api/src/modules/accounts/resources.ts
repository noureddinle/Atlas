import {
  type BankAccount,
  type BankAccountTarget,
  type DatabaseClient,
  findBankAccountById,
} from "@software/db";
import { AppError } from "@software/shared";

export async function loadAccount(
  db: DatabaseClient,
  target: BankAccountTarget,
): Promise<BankAccount> {
  const account = await findBankAccountById(db, target);

  if (!account) {
    throw new AppError("not_found", "Bank account not found.");
  }

  return account;
}
