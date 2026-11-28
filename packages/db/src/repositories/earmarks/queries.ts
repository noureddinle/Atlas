import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { earmarkColumns } from "./columns.js";
import type {
  Earmark,
  EarmarkPage,
  EarmarkScope,
  EarmarkTarget,
  EarmarkWalletTarget,
  ListEarmarksInput,
} from "./types.js";
import {
  normalizeEarmarkListInput,
  normalizeEarmarkTarget,
  normalizeEarmarkWalletTarget,
} from "./validation.js";

function scopedEarmarks(db: Kysely<Database>, scope: EarmarkScope) {
  return db
    .selectFrom("earmarks")
    .where("earmarks.merchant_id", "=", scope.merchant_id);
}

function earmarkByIdQuery(db: Kysely<Database>, input: EarmarkTarget) {
  const target = normalizeEarmarkTarget(input);

  return scopedEarmarks(db, target)
    .select(earmarkColumns)
    .where("earmarks.id", "=", target.earmark_id);
}

export function findEarmarkById(
  db: Kysely<Database>,
  input: EarmarkTarget,
): Promise<Earmark | undefined> {
  return earmarkByIdQuery(db, input).executeTakeFirst();
}

export function lockEarmarkById(
  trx: Transaction<Database>,
  input: EarmarkTarget,
): Promise<Earmark | undefined> {
  return earmarkByIdQuery(trx, input).forUpdate().executeTakeFirst();
}

export async function listEarmarks(
  db: Kysely<Database>,
  input: ListEarmarksInput,
): Promise<EarmarkPage> {
  const scope = normalizeEarmarkListInput(input);
  let base = scopedEarmarks(db, scope);

  if (scope.wallet_id !== undefined) {
    base = base.where("earmarks.wallet_id", "=", scope.wallet_id);
  }

  let query = base
    .select(earmarkColumns)
    .orderBy("earmarks.id", "desc")
    .limit(scope.limit + 1);

  if (scope.archived !== undefined) {
    query = query.where(
      "earmarks.archived_at",
      scope.archived ? "is not" : "is",
      null,
    );
  }

  if (scope.after_earmark_id !== undefined) {
    const cursor = base
      .select("earmarks.id")
      .where("earmarks.id", "=", scope.after_earmark_id);

    query = query.where(sql<boolean>`earmarks.id < (${cursor})`);
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function findWalletEarmarkedAmount(
  db: Kysely<Database>,
  input: EarmarkWalletTarget,
): Promise<bigint | undefined> {
  const target = normalizeEarmarkWalletTarget(input);

  const row = await db
    .selectFrom("wallets")
    .leftJoin("earmarks", (join) =>
      join
        .onRef("earmarks.wallet_id", "=", "wallets.id")
        .onRef("earmarks.merchant_id", "=", "wallets.merchant_id")
        .onRef("earmarks.currency", "=", "wallets.currency")
        .on("earmarks.archived_at", "is", null)
        .on((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pot_transfers as conversion")
                .select("conversion.id")
                .whereRef("conversion.source_earmark_id", "=", "earmarks.id")
                .whereRef("conversion.merchant_id", "=", "earmarks.merchant_id")
                .whereRef("conversion.wallet_id", "=", "earmarks.wallet_id")
                .whereRef("conversion.currency", "=", "earmarks.currency")
                .where("conversion.direction", "=", "in")
                .where("conversion.status", "in", ["pending", "processing"])
                .where("conversion.reservation_transaction_id", "is not", null),
            ),
          ),
        ),
    )
    .select(
      sql<string>`coalesce(sum(earmarks.amount_minor), 0)::text`.as(
        "earmarked_minor",
      ),
    )
    .where("wallets.id", "=", target.wallet_id)
    .where("wallets.merchant_id", "=", target.merchant_id)
    .where("wallets.currency", "=", "MAD")
    .groupBy("wallets.id")
    .executeTakeFirst();

  return row === undefined ? undefined : BigInt(row.earmarked_minor);
}