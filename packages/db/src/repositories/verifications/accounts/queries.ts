import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockAccountById } from "../../accounts/queries.js";
import { accountVerificationColumns } from "./columns.js";
import type {
  AccountVerification,
  AccountVerificationPage,
  AccountVerificationProviderReference,
  AccountVerificationScope,
  AccountVerificationTarget,
  ListAccountVerificationsInput,
} from "./types.js";
import { assertAccountVerificationReference } from "./validation.js";

function scopedAccountVerifications(db: Kysely<Database>, scope: AccountVerificationScope) {
  return db
    .selectFrom("account_verifications")
    .select(accountVerificationColumns)
    .where("account_id", "=", scope.account_id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode);
}

export function findAccountVerificationById(
  db: Kysely<Database>,
  input: AccountVerificationTarget,
): Promise<AccountVerification | undefined> {
  return scopedAccountVerifications(db, input)
    .where("id", "=", input.verification_id)
    .executeTakeFirst();
}

// Trusted gateway callback routing only. Provider references stay out of UI
// account projections and the assistant's tool interface.
export function findAccountVerificationByProviderReference(
  db: Kysely<Database>,
  input: AccountVerificationProviderReference,
): Promise<AccountVerification | undefined> {
  assertAccountVerificationReference(input.provider_reference);
  return db
    .selectFrom("account_verifications")
    .select(accountVerificationColumns)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("provider_reference", "=", input.provider_reference)
    .executeTakeFirst();
}

export function findLatestAccountVerification(
  db: Kysely<Database>,
  scope: AccountVerificationScope,
): Promise<AccountVerification | undefined> {
  return scopedAccountVerifications(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .executeTakeFirst();
}

export async function lockAccountVerificationById(
  trx: Transaction<Database>,
  input: AccountVerificationTarget,
): Promise<AccountVerification | undefined> {
  if (!(await lockAccountById(trx, input))) return undefined;
  return scopedAccountVerifications(trx, input)
    .where("id", "=", input.verification_id)
    .forUpdate()
    .executeTakeFirst();
}

export async function listAccountVerifications(
  db: Kysely<Database>,
  input: ListAccountVerificationsInput,
): Promise<AccountVerificationPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }
  let query = scopedAccountVerifications(db, input)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (account_verifications.created_at, account_verifications.id) < (
        SELECT cursor.created_at, cursor.id FROM public.account_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.account_id = ${input.account_id}::uuid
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
