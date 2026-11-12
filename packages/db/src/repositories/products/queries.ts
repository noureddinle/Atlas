import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { productColumns } from "./columns.js";
import type {
  ListProductsInput,
  Product,
  ProductPage,
  ProductScope,
  ProductTarget,
} from "./types.js";
import {
  normalizeProductListInput,
  normalizeProductScope,
  normalizeProductUuid,
} from "./validation.js";

function scopedProducts(db: Kysely<Database>, scope: ProductScope) {
  return db
    .selectFrom("products")
    .where("products.merchant_id", "=", scope.merchant_id)
    .where("products.mode", "=", scope.mode);
}

export async function findProductById(
  db: Kysely<Database>,
  input: ProductTarget,
): Promise<Product | undefined> {
  return scopedProducts(db, normalizeProductScope(input))
    .select(productColumns)
    .where("products.id", "=", normalizeProductUuid(input.product_id))
    .executeTakeFirst();
}

export async function listProducts(
  db: Kysely<Database>,
  input: ListProductsInput,
): Promise<ProductPage> {
  const scope = normalizeProductListInput(input);

  let query = scopedProducts(db, scope)
    .select(productColumns)
    .orderBy("products.created_at", "desc")
    .orderBy("products.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) {
    query = query.where("products.active", "=", scope.active);
  }

  if (scope.after_product_id !== undefined) {
    // Resolve the cursor inside PostgreSQL to preserve timestamp precision.
    const cursor = scopedProducts(db, scope)
      .select(["products.created_at", "products.id"])
      .where("products.id", "=", scope.after_product_id);

    query = query.where(
      sql<boolean>`(products.created_at, products.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor:
      rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}