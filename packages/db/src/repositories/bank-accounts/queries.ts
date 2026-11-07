import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { bankAccountColumns } from "./columns.js";
import type {
  BankAccount,
  BankAccountPage,
  BankAccountTarget,
  ListMerchantBankAccountsInput,
} from "./types.js";

export function findBankAccountById(
  db: Kysely<Database>,
  input: BankAccountTarget,
): Promise<BankAccount | undefined> {
  return db
    .selectFrom("bank_accounts")
    .select(bankAccountColumns)
    .where("id", "=", input.bank_account_id)
    .where("merchant_id", "=", input.merchant_id)
    .executeTakeFirst();
}

// A display preference is not proof of payout eligibility.
export function findDefaultBankAccount(
  db: Kysely<Database>,
  merchantId: string,
): Promise<BankAccount | undefined> {
  return db
    .selectFrom("bank_accounts")
    .select(bankAccountColumns)
    .where("merchant_id", "=", merchantId)
    .where("is_default", "=", true)
    .where("disabled_at", "is", null)
    .executeTakeFirst();
}

export async function lockBankAccountById(
  trx: Transaction<Database>,
  input: BankAccountTarget,
): Promise<BankAccount | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;
  return trx
    .selectFrom("bank_accounts")
    .select(bankAccountColumns)
    .where("id", "=", input.bank_account_id)
    .where("merchant_id", "=", input.merchant_id)
    .forUpdate()
    .executeTakeFirst();
}

export async function listMerchantBankAccounts(
  db: Kysely<Database>,
  input: ListMerchantBankAccountsInput,
): Promise<BankAccountPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank account page limit must be between 1 and 100");
  }
  let query = db
    .selectFrom("bank_accounts")
    .select(bankAccountColumns)
    .where("merchant_id", "=", input.merchant_id)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_disabled !== true) query = query.where("disabled_at", "is", null);
  if (input.after_bank_account_id !== undefined) {
    query = query.where(sql<boolean>`
      (bank_accounts.created_at, bank_accounts.id) < (
        SELECT cursor.created_at, cursor.id FROM public.bank_accounts AS cursor
        WHERE cursor.id = ${input.after_bank_account_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
