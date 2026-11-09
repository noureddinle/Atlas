import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockMerchantById } from "../../merchants/queries.js";
import { verificationColumns } from "./columns.js";
import type {
  ListMerchantVerificationsInput,
  MerchantVerification,
  MerchantVerificationScope,
  MerchantVerificationTarget,
  VerificationPage,
  VerificationProviderReference,
} from "./types.js";
import { assertProviderReference } from "./validation.js";

function scopedVerifications(db: Kysely<Database>, scope: MerchantVerificationScope) {
  return db
    .selectFrom("merchant_verifications")
    .select(verificationColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode);
}

export function findMerchantVerificationById(
  db: Kysely<Database>,
  input: MerchantVerificationTarget,
): Promise<MerchantVerification | undefined> {
  return scopedVerifications(db, input).where("id", "=", input.verification_id).executeTakeFirst();
}

// For authenticated payment provider callbacks. Provider references and payment provider/mode
// routing must come from the gateways integration, never from a model or redirect.
export function findVerificationByProviderReference(
  db: Kysely<Database>,
  input: VerificationProviderReference,
): Promise<MerchantVerification | undefined> {
  assertProviderReference(input.provider_reference);
  return db
    .selectFrom("merchant_verifications")
    .select(verificationColumns)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("provider_reference", "=", input.provider_reference)
    .executeTakeFirst();
}

// Latest attempt is history metadata, not proof that a wallet may be upgraded.
export function findLatestMerchantVerification(
  db: Kysely<Database>,
  scope: MerchantVerificationScope,
): Promise<MerchantVerification | undefined> {
  return scopedVerifications(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .executeTakeFirst();
}

export async function lockMerchantVerificationById(
  trx: Transaction<Database>,
  input: MerchantVerificationTarget,
): Promise<MerchantVerification | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;
  return scopedVerifications(trx, input)
    .where("id", "=", input.verification_id)
    .forUpdate()
    .executeTakeFirst();
}

export async function listMerchantVerifications(
  db: Kysely<Database>,
  input: ListMerchantVerificationsInput,
): Promise<VerificationPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Verification page limit must be between 1 and 100");
  }

  let query = scopedVerifications(db, input)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);

  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (merchant_verifications.created_at, merchant_verifications.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.merchant_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.payment_provider_id = ${input.payment_provider_id}
          AND cursor.mode = ${input.mode}::public.env_mode
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return {
    items,
    next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null,
  };
}
