import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { bankAccountColumns } from "./columns.js";
import { lockBankAccountById } from "./queries.js";
import type { BankAccount, BankAccountTarget, CreateBankAccountInput } from "./types.js";
import { assertCreateBankAccountInput } from "./validation.js";

// The service validates/encrypts the RIB and derives its last four digits.
// Neither encryption nor partner verification is performed by the repository.
export async function createBankAccount(
  trx: Transaction<Database>,
  input: CreateBankAccountInput,
): Promise<BankAccount | undefined> {
  assertCreateBankAccountInput(input);
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;
  return trx
    .insertInto("bank_accounts")
    .values({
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
    .returning(bankAccountColumns)
    .executeTakeFirst();
}

export async function setDefaultBankAccount(
  trx: Transaction<Database>,
  input: BankAccountTarget,
): Promise<BankAccount | undefined> {
  const account = await lockBankAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;
  if (account.is_default) return account;

  // Validate the target before clearing the previous preference. Both writes
  // share the merchant lock and roll back with the caller transaction.
  await trx
    .updateTable("bank_accounts")
    .set({ is_default: false, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", input.merchant_id)
    .where("is_default", "=", true)
    .where("id", "!=", input.bank_account_id)
    .execute();

  return trx
    .updateTable("bank_accounts")
    .set({ is_default: true, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.bank_account_id)
    .where("disabled_at", "is", null)
    .returning(bankAccountColumns)
    .executeTakeFirst();
}

// Retain history and payout references. No automatic replacement destination or
// reactivation is provided; a replacement account gets its own partner checks.
export async function disableBankAccount(
  trx: Transaction<Database>,
  input: BankAccountTarget,
): Promise<BankAccount | undefined> {
  const account = await lockBankAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;
  return trx
    .updateTable("bank_accounts")
    .set({
      disabled_at: sql<Date>`statement_timestamp()`,
      is_default: false,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", input.merchant_id)
    .where("id", "=", input.bank_account_id)
    .where("disabled_at", "is", null)
    .returning(bankAccountColumns)
    .executeTakeFirst();
}
