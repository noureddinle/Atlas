import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { providerAccountColumns, qualifiedProviderAccountColumns } from "./columns.js";
import { lockProviderAccountContext } from "./locking.js";
import type {
  ListProviderAccountsInput,
  ProviderAccount,
  ProviderAccountPage,
  ProviderAccountScope,
} from "./types.js";

// Internal builder shared with the explicit credential projection.
export function activeProviderAccountQuery(db: Kysely<Database>, scope: ProviderAccountScope) {
  return db
    .selectFrom("provider_accounts")
    .innerJoin("merchants", "merchants.id", "provider_accounts.merchant_id")
    .innerJoin("payment_providers", "payment_providers.id", "provider_accounts.payment_provider_id")
    .select(qualifiedProviderAccountColumns)
    .where("provider_accounts.merchant_id", "=", scope.merchant_id)
    .where("provider_accounts.payment_provider_id", "=", scope.payment_provider_id)
    .where("provider_accounts.mode", "=", scope.mode)
    .where("provider_accounts.active", "=", true)
    .where("payment_providers.active", "=", true)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      scope.mode === "test" ? eb.val(true) : eb("merchants.status", "=", "approved"),
    );
}

export function findProviderAccount(
  db: Kysely<Database>,
  scope: ProviderAccountScope,
): Promise<ProviderAccount | undefined> {
  return db
    .selectFrom("provider_accounts")
    .select(providerAccountColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveProviderAccount(
  db: Kysely<Database>,
  scope: ProviderAccountScope,
): Promise<ProviderAccount | undefined> {
  return activeProviderAccountQuery(db, scope).executeTakeFirst();
}

export async function lockActiveProviderAccount(
  trx: Transaction<Database>,
  scope: ProviderAccountScope,
): Promise<ProviderAccount | undefined> {
  if (!(await lockProviderAccountContext(trx, scope))) return undefined;
  return activeProviderAccountQuery(trx, scope).forUpdate("provider_accounts").executeTakeFirst();
}

export async function listProviderAccounts(
  db: Kysely<Database>,
  input: ListProviderAccountsInput,
): Promise<ProviderAccountPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Payment provider account page limit must be between 1 and 100");
  let query = db
    .selectFrom("provider_accounts")
    .select(providerAccountColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_account_id !== undefined)
    query = query.where(sql<boolean>`
    (provider_accounts.created_at, provider_accounts.id) < (
      SELECT cursor.created_at, cursor.id FROM public.provider_accounts AS cursor
      WHERE cursor.id = ${input.after_account_id}::uuid
        AND cursor.merchant_id = ${input.merchant_id}::uuid
        AND cursor.mode = ${input.mode}::public.env_mode
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
