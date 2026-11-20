import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { priceColumns } from "./columns.js";
import type { ListPricesInput, Price, PricePage, PriceScope, PriceTarget } from "./types.js";
import { normalizePriceListInput, normalizePriceScope } from "./validation.js";

function scopedPrices(db: Kysely<Database>, scope: PriceScope) {
  return db
    .selectFrom("product_prices")
    .where("product_prices.merchant_id", "=", scope.merchant_id)
    .where("product_prices.mode", "=", scope.mode)
    .where("product_prices.product_id", "=", scope.product_id);
}

export async function findPriceById(
  db: Kysely<Database>,
  input: PriceTarget,
): Promise<Price | undefined> {
  return scopedPrices(db, normalizePriceScope(input))
    .select(priceColumns)
    .where("product_prices.id", "=", billingUuid(input.price_id))
    .executeTakeFirst();
}

export async function listPrices(db: Kysely<Database>, input: ListPricesInput): Promise<PricePage> {
  const scope = normalizePriceListInput(input);
  let query = scopedPrices(db, scope)
    .select(priceColumns)
    .orderBy("product_prices.created_at", "desc")
    .orderBy("product_prices.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) query = query.where("product_prices.active", "=", scope.active);
  if (scope.plan_id !== undefined)
    query = query.where("product_prices.plan_id", "=", scope.plan_id);
  if (scope.pricing_type !== undefined)
    query = query.where("product_prices.pricing_type", "=", scope.pricing_type);

  if (scope.after_price_id !== undefined) {
    // Keep PostgreSQL's full timestamp precision when resolving the cursor.
    const cursor = scopedPrices(db, scope)
      .select(["product_prices.created_at", "product_prices.id"])
      .where("product_prices.id", "=", scope.after_price_id);
    query = query.where(sql<boolean>`(product_prices.created_at, product_prices.id) < (${cursor})`);
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);
  return { items, next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null };
}

export async function findMerchantPriceById(
  db: Kysely<Database>,
  input: Pick<PriceTarget, "merchant_id" | "mode" | "price_id">,
): Promise<Price | undefined> {
  const scope = billingScope(input);

  return db
    .selectFrom("product_prices")
    .select(priceColumns)
    .where("product_prices.merchant_id", "=", scope.merchant_id)
    .where("product_prices.mode", "=", scope.mode)
    .where("product_prices.id", "=", billingUuid(input.price_id))
    .executeTakeFirst();
}
