import { type Kysely, sql } from "kysely";
import type { Database } from "../../../client/types.js";
import { recipientVerificationColumns } from "./columns.js";
import type {
  ListMerchantRecipientVerificationsInput,
  MerchantRecipientVerification,
  MerchantRecipientVerificationPage,
  MerchantRecipientVerificationScope,
  MerchantRecipientVerificationTarget,
} from "./types.js";

function merchantRecipientVerifications(
  db: Kysely<Database>,
  scope: MerchantRecipientVerificationScope,
) {
  return db
    .selectFrom("recipient_verifications")
    .innerJoin(
      "payment_providers",
      "payment_providers.id",
      "recipient_verifications.payment_provider_id",
    )
    .select(
      recipientVerificationColumns.map((column) => `recipient_verifications.${column}` as const),
    )
    .select("payment_providers.code as payment_provider_code")
    .where("recipient_verifications.merchant_id", "=", scope.merchant_id)
    .where("recipient_verifications.recipient_id", "=", scope.recipient_id);
}

export function findMerchantRecipientVerificationById(
  db: Kysely<Database>,
  input: MerchantRecipientVerificationTarget,
): Promise<MerchantRecipientVerification | undefined> {
  return merchantRecipientVerifications(db, input)
    .where("recipient_verifications.id", "=", input.verification_id)
    .executeTakeFirst();
}

export async function listMerchantRecipientVerifications(
  db: Kysely<Database>,
  input: ListMerchantRecipientVerificationsInput,
): Promise<MerchantRecipientVerificationPage> {
  const limit = input.limit ?? 50;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }

  let query = merchantRecipientVerifications(db, input)
    .orderBy("recipient_verifications.created_at", "desc")
    .orderBy("recipient_verifications.id", "desc")
    .limit(limit + 1);

  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (recipient_verifications.created_at, recipient_verifications.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.recipient_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.recipient_id = ${input.recipient_id}::uuid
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
