import { type Kysely, sql } from "kysely";
import type { Database } from "../../../client/types.js";
import { checkoutOriginColumns } from "./columns.js";
import type {
  CheckoutOrigin,
  CheckoutOriginPage,
  CheckoutOriginScope,
  CheckoutOriginTarget,
  ListCheckoutOriginsInput,
} from "./types.js";
import {
  normalizeCheckoutOriginListInput,
  normalizeCheckoutOriginScope,
  normalizeCheckoutOriginUuid,
} from "./validation.js";

function scopedCheckoutOrigins(db: Kysely<Database>, scope: CheckoutOriginScope) {
  return db
    .selectFrom("checkout_origins")
    .where("checkout_origins.merchant_id", "=", scope.merchant_id)
    .where("checkout_origins.mode", "=", scope.mode);
}

export async function findCheckoutOriginById(
  db: Kysely<Database>,
  input: CheckoutOriginTarget,
): Promise<CheckoutOrigin | undefined> {
  const scope = normalizeCheckoutOriginScope(input);
  const originId = normalizeCheckoutOriginUuid(input.checkout_origin_id);

  return scopedCheckoutOrigins(db, scope)
    .select(checkoutOriginColumns)
    .where("checkout_origins.id", "=", originId)
    .executeTakeFirst();
}

export async function listCheckoutOrigins(
  db: Kysely<Database>,
  input: ListCheckoutOriginsInput,
): Promise<CheckoutOriginPage> {
  const scope = normalizeCheckoutOriginListInput(input);

  let query = scopedCheckoutOrigins(db, scope)
    .select(checkoutOriginColumns)
    .orderBy("checkout_origins.created_at", "desc")
    .orderBy("checkout_origins.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) {
    query = query.where("checkout_origins.active", "=", scope.active);
  }

  if (scope.after_checkout_origin_id !== undefined) {
    // Keep the cursor timestamp in PostgreSQL to preserve its full precision.
    const cursor = scopedCheckoutOrigins(db, scope)
      .select(["checkout_origins.created_at", "checkout_origins.id"])
      .where("checkout_origins.id", "=", scope.after_checkout_origin_id);

    query = query.where(
      sql<boolean>`(checkout_origins.created_at, checkout_origins.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function listActiveCheckoutOrigins(
  db: Kysely<Database>,
  input: CheckoutOriginScope,
): Promise<string[]> {
  const scope = normalizeCheckoutOriginScope(input);

  const rows = await scopedCheckoutOrigins(db, scope)
    .select("checkout_origins.origin")
    .where("checkout_origins.active", "=", true)
    .orderBy("checkout_origins.origin", "asc")
    .execute();

  return rows.map((row) => row.origin);
}
