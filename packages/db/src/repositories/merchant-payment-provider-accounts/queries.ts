import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  merchantPaymentProviderAccountColumns,
  qualifiedMerchantPaymentProviderAccountColumns,
} from "./columns.js";
import { lockMerchantPaymentProviderContext } from "./locking.js";
import type {
  ListMerchantPaymentProviderAccountsInput,
  MerchantPaymentProviderAccount,
  MerchantPaymentProviderPage,
  MerchantPaymentProviderScope,
} from "./types.js";

// Internal builder shared with the explicit credential projection.
export function activeMerchantPaymentProviderAccountQuery(
  db: Kysely<Database>,
  scope: MerchantPaymentProviderScope,
) {
  return db
    .selectFrom("merchant_payment_provider_accounts")
    .innerJoin("merchants", "merchants.id", "merchant_payment_provider_accounts.merchant_id")
    .innerJoin(
      "payment_providers",
      "payment_providers.id",
      "merchant_payment_provider_accounts.payment_provider_id",
    )
    .select(qualifiedMerchantPaymentProviderAccountColumns)
    .where("merchant_payment_provider_accounts.merchant_id", "=", scope.merchant_id)
    .where("merchant_payment_provider_accounts.payment_provider_id", "=", scope.payment_provider_id)
    .where("merchant_payment_provider_accounts.mode", "=", scope.mode)
    .where("merchant_payment_provider_accounts.active", "=", true)
    .where("payment_providers.active", "=", true)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      scope.mode === "test" ? eb.val(true) : eb("merchants.status", "=", "approved"),
    );
}

export function findMerchantPaymentProviderAccount(
  db: Kysely<Database>,
  scope: MerchantPaymentProviderScope,
): Promise<MerchantPaymentProviderAccount | undefined> {
  return db
    .selectFrom("merchant_payment_provider_accounts")
    .select(merchantPaymentProviderAccountColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveMerchantPaymentProviderAccount(
  db: Kysely<Database>,
  scope: MerchantPaymentProviderScope,
): Promise<MerchantPaymentProviderAccount | undefined> {
  return activeMerchantPaymentProviderAccountQuery(db, scope).executeTakeFirst();
}

export async function lockActiveMerchantPaymentProviderAccount(
  trx: Transaction<Database>,
  scope: MerchantPaymentProviderScope,
): Promise<MerchantPaymentProviderAccount | undefined> {
  if (!(await lockMerchantPaymentProviderContext(trx, scope))) return undefined;
  return activeMerchantPaymentProviderAccountQuery(trx, scope)
    .forUpdate("merchant_payment_provider_accounts")
    .executeTakeFirst();
}

export async function listMerchantPaymentProviderAccounts(
  db: Kysely<Database>,
  input: ListMerchantPaymentProviderAccountsInput,
): Promise<MerchantPaymentProviderPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Payment provider account page limit must be between 1 and 100");
  let query = db
    .selectFrom("merchant_payment_provider_accounts")
    .select(merchantPaymentProviderAccountColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_account_id !== undefined)
    query = query.where(sql<boolean>`
    (merchant_payment_provider_accounts.created_at, merchant_payment_provider_accounts.id) < (
      SELECT cursor.created_at, cursor.id FROM public.merchant_payment_provider_accounts AS cursor
      WHERE cursor.id = ${input.after_account_id}::uuid
        AND cursor.merchant_id = ${input.merchant_id}::uuid
        AND cursor.mode = ${input.mode}::public.env_mode
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
