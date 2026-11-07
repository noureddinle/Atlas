import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  merchantAcquirerAccountColumns,
  qualifiedMerchantAcquirerAccountColumns,
} from "./columns.js";
import { lockMerchantAcquirerContext } from "./locking.js";
import type {
  ListMerchantAcquirerAccountsInput,
  MerchantAcquirerAccount,
  MerchantAcquirerPage,
  MerchantAcquirerScope,
} from "./types.js";

// Internal builder shared with the explicit credential projection.
export function activeMerchantAcquirerAccountQuery(
  db: Kysely<Database>,
  scope: MerchantAcquirerScope,
) {
  return db
    .selectFrom("merchant_acquirer_accounts")
    .innerJoin("merchants", "merchants.id", "merchant_acquirer_accounts.merchant_id")
    .innerJoin("acquirers", "acquirers.id", "merchant_acquirer_accounts.acquirer_id")
    .select(qualifiedMerchantAcquirerAccountColumns)
    .where("merchant_acquirer_accounts.merchant_id", "=", scope.merchant_id)
    .where("merchant_acquirer_accounts.acquirer_id", "=", scope.acquirer_id)
    .where("merchant_acquirer_accounts.mode", "=", scope.mode)
    .where("merchant_acquirer_accounts.active", "=", true)
    .where("acquirers.active", "=", true)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      scope.mode === "test" ? eb.val(true) : eb("merchants.status", "=", "approved"),
    );
}

export function findMerchantAcquirerAccount(
  db: Kysely<Database>,
  scope: MerchantAcquirerScope,
): Promise<MerchantAcquirerAccount | undefined> {
  return db
    .selectFrom("merchant_acquirer_accounts")
    .select(merchantAcquirerAccountColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("acquirer_id", "=", scope.acquirer_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveMerchantAcquirerAccount(
  db: Kysely<Database>,
  scope: MerchantAcquirerScope,
): Promise<MerchantAcquirerAccount | undefined> {
  return activeMerchantAcquirerAccountQuery(db, scope).executeTakeFirst();
}

export async function lockActiveMerchantAcquirerAccount(
  trx: Transaction<Database>,
  scope: MerchantAcquirerScope,
): Promise<MerchantAcquirerAccount | undefined> {
  if (!(await lockMerchantAcquirerContext(trx, scope))) return undefined;
  return activeMerchantAcquirerAccountQuery(trx, scope)
    .forUpdate("merchant_acquirer_accounts")
    .executeTakeFirst();
}

export async function listMerchantAcquirerAccounts(
  db: Kysely<Database>,
  input: ListMerchantAcquirerAccountsInput,
): Promise<MerchantAcquirerPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Partner account page limit must be between 1 and 100");
  let query = db
    .selectFrom("merchant_acquirer_accounts")
    .select(merchantAcquirerAccountColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_account_id !== undefined)
    query = query.where(sql<boolean>`
    (merchant_acquirer_accounts.created_at, merchant_acquirer_accounts.id) < (
      SELECT cursor.created_at, cursor.id FROM public.merchant_acquirer_accounts AS cursor
      WHERE cursor.id = ${input.after_account_id}::uuid
        AND cursor.merchant_id = ${input.merchant_id}::uuid
        AND cursor.mode = ${input.mode}::public.env_mode
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
