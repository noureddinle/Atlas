import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { accountColumns } from "./columns.js";
import type { AccountCredentials, AccountTarget } from "./types.js";

export function findAccountCredentialsById(
  db: Kysely<Database>,
  input: AccountTarget,
): Promise<AccountCredentials | undefined> {
  return db
    .selectFrom("accounts")
    .select(accountColumns)
    .select("rib_encrypted")
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.account_id)
    .where("disabled_at", "is", null)
    .executeTakeFirst();
}
