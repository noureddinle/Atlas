import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockRecipientById } from "../../recipients/queries.js";
import { recipientVerificationColumns } from "./columns.js";
import type {
  ListRecipientVerificationsInput,
  RecipientVerification,
  RecipientVerificationPage,
  RecipientVerificationProviderReference,
  RecipientVerificationScope,
  RecipientVerificationTarget,
} from "./types.js";
import { assertRecipientVerificationReference } from "./validation.js";

function scopedRecipientVerifications(db: Kysely<Database>, scope: RecipientVerificationScope) {
  return db
    .selectFrom("recipient_verifications")
    .select(recipientVerificationColumns)
    .where("recipient_id", "=", scope.recipient_id)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id);
}

export function findRecipientVerificationById(
  db: Kysely<Database>,
  input: RecipientVerificationTarget,
): Promise<RecipientVerification | undefined> {
  return scopedRecipientVerifications(db, input)
    .where("id", "=", input.verification_id)
    .executeTakeFirst();
}

// Trusted gateway callback routing only. Provider references stay out of UI
// recipient projections and the chat's tool interface.
export function findRecipientVerificationByProviderReference(
  db: Kysely<Database>,
  input: RecipientVerificationProviderReference,
): Promise<RecipientVerification | undefined> {
  assertRecipientVerificationReference(input.provider_reference);
  return db
    .selectFrom("recipient_verifications")
    .select(recipientVerificationColumns)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("provider_reference", "=", input.provider_reference)
    .executeTakeFirst();
}

export function findLatestRecipientVerification(
  db: Kysely<Database>,
  scope: RecipientVerificationScope,
): Promise<RecipientVerification | undefined> {
  return scopedRecipientVerifications(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .executeTakeFirst();
}

export async function lockRecipientVerificationById(
  trx: Transaction<Database>,
  input: RecipientVerificationTarget,
): Promise<RecipientVerification | undefined> {
  if (
    !(await lockRecipientById(trx, {
      merchant_id: input.merchant_id,
      recipient_id: input.recipient_id,
    }))
  )
    return undefined;
  return scopedRecipientVerifications(trx, input)
    .where("id", "=", input.verification_id)
    .forUpdate()
    .executeTakeFirst();
}

export async function listRecipientVerifications(
  db: Kysely<Database>,
  input: ListRecipientVerificationsInput,
): Promise<RecipientVerificationPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }
  let query = scopedRecipientVerifications(db, input)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (recipient_verifications.created_at, recipient_verifications.id) < (
        SELECT cursor.created_at, cursor.id FROM public.recipient_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.recipient_id = ${input.recipient_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.payment_provider_id = ${input.payment_provider_id}
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
