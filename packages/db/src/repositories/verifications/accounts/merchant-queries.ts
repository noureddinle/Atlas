import { type Kysely, sql } from "kysely";
import type { Database } from "../../../client/types.js";
import { bankVerificationColumns } from "./columns.js";
import type {
  ListMerchantBankVerificationsInput,
  MerchantBankVerification,
  MerchantBankVerificationPage,
  MerchantBankVerificationScope,
  MerchantBankVerificationTarget,
} from "./types.js";

function merchantBankVerifications(db: Kysely<Database>, scope: MerchantBankVerificationScope) {
  return db
    .selectFrom("bank_account_verifications")
    .innerJoin(
      "payment_providers",
      "payment_providers.id",
      "bank_account_verifications.payment_provider_id",
    )
    .select(
      bankVerificationColumns.map((column) => `bank_account_verifications.${column}` as const),
    )
    .select("payment_providers.code as payment_provider_code")
    .where("bank_account_verifications.merchant_id", "=", scope.merchant_id)
    .where("bank_account_verifications.bank_account_id", "=", scope.bank_account_id)
    .where("bank_account_verifications.mode", "=", scope.mode);
}

export function findMerchantBankVerificationById(
  db: Kysely<Database>,
  input: MerchantBankVerificationTarget,
): Promise<MerchantBankVerification | undefined> {
  return merchantBankVerifications(db, input)
    .where("bank_account_verifications.id", "=", input.verification_id)
    .executeTakeFirst();
}

export async function listMerchantBankVerifications(
  db: Kysely<Database>,
  input: ListMerchantBankVerificationsInput,
): Promise<MerchantBankVerificationPage> {
  const limit = input.limit ?? 50;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Bank verification page limit must be between 1 and 100");
  }

  let query = merchantBankVerifications(db, input)
    .orderBy("bank_account_verifications.created_at", "desc")
    .orderBy("bank_account_verifications.id", "desc")
    .limit(limit + 1);

  if (input.after_verification_id !== undefined) {
    query = query.where(sql<boolean>`
      (bank_account_verifications.created_at, bank_account_verifications.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.bank_account_verifications AS cursor
        WHERE cursor.id = ${input.after_verification_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.bank_account_id = ${input.bank_account_id}::uuid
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
