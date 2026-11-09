import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { bankAccountColumns } from "./columns.js";
import type { BankAccountCredentials, BankAccountTarget } from "./types.js";

export function findBankAccountCredentialsById(
  db: Kysely<Database>,
  input: BankAccountTarget,
): Promise<BankAccountCredentials | undefined> {
  return db
    .selectFrom("bank_accounts")
    .select(bankAccountColumns)
    .select("rib_encrypted")
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.bank_account_id)
    .where("disabled_at", "is", null)
    .executeTakeFirst();
}
