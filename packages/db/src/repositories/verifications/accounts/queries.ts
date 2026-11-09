import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockBankAccountById } from "../../accounts/queries.js";
import { bankVerificationColumns } from "./columns.js";
import type {
  BankVerification,
  BankVerificationPage,
  BankVerificationProviderReference,
  BankVerificationScope,
  BankVerificationTarget,
  ListBankVerificationsInput,
} from "./types.js";
import { assertBankVerificationReference } from "./validation.js";

function scopedBankVerifications(db: Kysely<Database>, scope: BankVerificationScope) {
  return db
    .selectFrom("bank_account_verifications")
    .select(bankVerificationColumns)
    .where("bank_account_id", "=", scope.bank_account_id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode);
}

export function findBankVerificationById(
  db: Kysely<Database>,
  input: BankVerificationTarget,
): Promise<BankVerification | undefined> {
  return scopedBankVerifications(db, input)
    .where("id", "=", input.verification_id)
    .executeTakeFirst();
}

// Trusted gateway callback routing only. Provider references stay out of UI
// account projections and the assistant's tool interface.
export function findBankVerificationByProviderReference(
  db: Kysely<Database>,
  input: BankVerificationProviderReference,
): Promise<BankVerification | undefined> {
  assertBankVerificationReference(input.provider_reference);
  return db
    .selectFrom("bank_account_verifications")
    .select(bankVerificationColumns)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("provider_reference", "=", input.provider_reference)
    .executeTakeFirst();
}

export function findLatestBankVerification(
  db: Kysely<Database>,
  scope: BankVerificationScope,
): Promise<BankVerification | undefined> {
  return scopedBankVerifications(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .executeTakeFirst();
}

export async function lockBankVerificationById(
  trx: Transaction<Database>,
  input: BankVerificationTarget,
): Promise<BankVerification | undefined> {
  if (!(await lockBankAccountById(trx, input))) return undefined;
  return scopedBankVerifications(trx, input)
    .where("id", "=", input.verification_id)
    .forUpdate()
    .executeTakeFirst();
}

export async function listBankVerifications(
  db: Kysely<Database>,
  input: ListBankVerificationsInput,
): Promise<BankVerificationPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }
  let query = scopedBankVerifications(db, input)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (bank_account_verifications.created_at, bank_account_verifications.id) < (
        SELECT cursor.created_at, cursor.id FROM public.bank_account_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.bank_account_id = ${input.bank_account_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.payment_provider_id = ${input.payment_provider_id}
          AND cursor.mode = ${input.mode}::public.env_mode
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
