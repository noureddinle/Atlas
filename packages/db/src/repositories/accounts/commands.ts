import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { accountColumns } from "./columns.js";
import { lockAccountById } from "./queries.js";
import type { Account, AccountTarget, CreateAccountInput } from "./types.js";
import { assertCreateAccountInput } from "./validation.js";

export async function createAccount(
  trx: Transaction<Database>,
  input: CreateAccountInput,
): Promise<Account | undefined> {
  assertCreateAccountInput(input);

  if (!(await lockMerchantById(trx, input.merchant_id))) {
    return undefined;
  }

  return trx
    .insertInto("accounts")
    .values({
      ...(input.id === undefined ? {} : { id: input.id.toLowerCase() }),
      merchant_id: input.merchant_id,
      holder_name: input.holder_name,
      bank_name: input.bank_name ?? null,
      rib_encrypted: input.rib_encrypted,
      rib_last4: input.rib_last4,
      verified: false,
      is_default: false,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(accountColumns)
    .executeTakeFirst();
}

export async function setDefaultAccount(
  trx: Transaction<Database>,
  input: AccountTarget,
): Promise<Account | undefined> {
  const account = await lockAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;
  if (account.is_default) return account;

  // Validate the target before clearing the previous preference. Both writes
  // share the merchant lock and roll back with the caller transaction.
  await trx
    .updateTable("accounts")
    .set({ is_default: false, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", input.merchant_id)
    .where("is_default", "=", true)
    .where("id", "!=", input.account_id)
    .execute();

  return trx
    .updateTable("accounts")
    .set({ is_default: true, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.account_id)
    .where("disabled_at", "is", null)
    .returning(accountColumns)
    .executeTakeFirst();
}

// Retain history and payout references. No automatic replacement destination or
// reactivation is provided; a replacement account gets its own payment provider checks.
export async function disableAccount(
  trx: Transaction<Database>,
  input: AccountTarget,
): Promise<Account | undefined> {
  const account = await lockAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;
  return trx
    .updateTable("accounts")
    .set({
      disabled_at: sql<Date>`statement_timestamp()`,
      is_default: false,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.account_id)
    .where("disabled_at", "is", null)
    .returning(accountColumns)
    .executeTakeFirst();
}
