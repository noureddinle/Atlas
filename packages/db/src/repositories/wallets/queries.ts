import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { walletColumns } from "./columns.js";
import type {
  ListMerchantWalletsInput,
  Wallet,
  WalletPage,
  WalletScope,
  WalletTarget,
} from "./types.js";

export function findWalletByScope(
  db: Kysely<Database>,
  scope: WalletScope,
): Promise<Wallet | undefined> {
  return db
    .selectFrom("wallets")
    .select(walletColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", scope.currency)
    .executeTakeFirst();
}

export function findWalletById(
  db: Kysely<Database>,
  input: WalletTarget,
): Promise<Wallet | undefined> {
  return db
    .selectFrom("wallets")
    .select(walletColumns)
    .where("id", "=", input.wallet_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("currency", "=", input.currency)
    .executeTakeFirst();
}

export async function lockWalletById(
  trx: Transaction<Database>,
  input: WalletTarget,
): Promise<Wallet | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;
  return trx
    .selectFrom("wallets")
    .select(walletColumns)
    .where("id", "=", input.wallet_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("currency", "=", input.currency)
    .forUpdate()
    .executeTakeFirst();
}

export async function listMerchantWallets(
  db: Kysely<Database>,
  input: ListMerchantWalletsInput,
): Promise<WalletPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Wallet page limit must be between 1 and 100");
  let query = db
    .selectFrom("wallets")
    .select(walletColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_wallet_id !== undefined)
    query = query.where(sql<boolean>`
    (wallets.created_at, wallets.id) < (
      SELECT cursor.created_at, cursor.id FROM public.wallets AS cursor
      WHERE cursor.id = ${input.after_wallet_id}::uuid
        AND cursor.merchant_id = ${input.merchant_id}::uuid
        AND cursor.mode = ${input.mode}::public.env_mode
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
