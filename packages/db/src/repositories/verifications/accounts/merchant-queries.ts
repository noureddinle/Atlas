import { type Kysely, sql } from "kysely";
import type { Database } from "../../../client/types.js";
import { accountVerificationColumns } from "./columns.js";
import type {
  ListMerchantAccountVerificationsInput,
  MerchantAccountVerification,
  MerchantAccountVerificationPage,
  MerchantAccountVerificationScope,
  MerchantAccountVerificationTarget,
} from "./types.js";

function merchantAccountVerifications(
  db: Kysely<Database>,
  scope: MerchantAccountVerificationScope,
) {
  return db
    .selectFrom("account_verifications")
    .innerJoin(
      "payment_providers",
      "payment_providers.id",
      "account_verifications.payment_provider_id",
    )
    .select(accountVerificationColumns.map((column) => `account_verifications.${column}` as const))
    .select("payment_providers.code as payment_provider_code")
    .where("account_verifications.merchant_id", "=", scope.merchant_id)
    .where("account_verifications.account_id", "=", scope.account_id)
    .where("account_verifications.mode", "=", scope.mode);
}

export function findMerchantAccountVerificationById(
  db: Kysely<Database>,
  input: MerchantAccountVerificationTarget,
): Promise<MerchantAccountVerification | undefined> {
  return merchantAccountVerifications(db, input)
    .where("account_verifications.id", "=", input.verification_id)
    .executeTakeFirst();
}

export async function listMerchantAccountVerifications(
  db: Kysely<Database>,
  input: ListMerchantAccountVerificationsInput,
): Promise<MerchantAccountVerificationPage> {
  const limit = input.limit ?? 50;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }

  let query = merchantAccountVerifications(db, input)
    .orderBy("account_verifications.created_at", "desc")
    .orderBy("account_verifications.id", "desc")
    .limit(limit + 1);

  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (account_verifications.created_at, account_verifications.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.account_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.account_id = ${input.account_id}::uuid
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
