import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantColumns, qualifiedMerchantColumns } from "./columns.js";
import type { ListUserMerchantsInput, Merchant, MerchantForUser, MerchantPage } from "./types.js";

function userMerchants(db: Kysely<Database>, userId: string) {
  return db
    .selectFrom("merchants")
    .innerJoin("merchant_members", "merchant_members.merchant_id", "merchants.id")
    .innerJoin("users", "users.id", "merchant_members.user_id")
    .select(qualifiedMerchantColumns)
    .select("merchant_members.role as membership_role")
    .where("merchant_members.user_id", "=", userId)
    .where("users.disabled_at", "is", null);
}

export function findMerchantById(
  db: Kysely<Database>,
  merchantId: string,
): Promise<Merchant | undefined> {
  return db
    .selectFrom("merchants")
    .select(merchantColumns)
    .where("id", "=", merchantId)
    .executeTakeFirst();
}

export function findMerchantForUser(
  db: Kysely<Database>,
  merchantId: string,
  userId: string,
): Promise<MerchantForUser | undefined> {
  return userMerchants(db, userId).where("merchants.id", "=", merchantId).executeTakeFirst();
}

export function lockMerchantById(
  trx: Transaction<Database>,
  merchantId: string,
): Promise<Merchant | undefined> {
  return trx
    .selectFrom("merchants")
    .select(merchantColumns)
    .where("id", "=", merchantId)
    .forUpdate()
    .executeTakeFirst();
}

export async function listUserMerchants(
  db: Kysely<Database>,
  input: ListUserMerchantsInput,
): Promise<MerchantPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Merchant page limit must be between 1 and 100");
  }

  let query = userMerchants(db, input.user_id)
    .orderBy("merchants.created_at", "desc")
    .orderBy("merchants.id", "desc")
    .limit(limit + 1);

  if (input.after_merchant_id !== undefined) {
    query = query.where(sql<boolean>`
      (merchants.created_at, merchants.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.merchants AS cursor
        JOIN public.merchant_members AS membership ON membership.merchant_id = cursor.id
        WHERE cursor.id = ${input.after_merchant_id}::uuid
          AND membership.user_id = ${input.user_id}::uuid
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
