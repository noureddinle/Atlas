import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantCheckoutOriginColumns } from "./columns.js";
import type {
  ListMerchantCheckoutOriginsInput,
  MerchantCheckoutOrigin,
  MerchantCheckoutOriginPage,
  MerchantCheckoutOriginScope,
  MerchantCheckoutOriginTarget,
} from "./types.js";
import {
  normalizeMerchantCheckoutOriginListInput,
  normalizeMerchantCheckoutOriginScope,
  normalizeMerchantCheckoutOriginUuid,
} from "./validation.js";

function scopedCheckoutOrigins(
  db: Kysely<Database>,
  scope: MerchantCheckoutOriginScope,
) {
  return db
    .selectFrom("merchant_checkout_origins")
    .where("merchant_checkout_origins.merchant_id", "=", scope.merchant_id)
    .where("merchant_checkout_origins.mode", "=", scope.mode);
}

export async function findMerchantCheckoutOriginById(
  db: Kysely<Database>,
  input: MerchantCheckoutOriginTarget,
): Promise<MerchantCheckoutOrigin | undefined> {
  const scope = normalizeMerchantCheckoutOriginScope(input);
  const originId = normalizeMerchantCheckoutOriginUuid(input.checkout_origin_id);

  return scopedCheckoutOrigins(db, scope)
    .select(merchantCheckoutOriginColumns)
    .where("merchant_checkout_origins.id", "=", originId)
    .executeTakeFirst();
}

export async function listMerchantCheckoutOrigins(
  db: Kysely<Database>,
  input: ListMerchantCheckoutOriginsInput,
): Promise<MerchantCheckoutOriginPage> {
  const scope = normalizeMerchantCheckoutOriginListInput(input);

  let query = scopedCheckoutOrigins(db, scope)
    .select(merchantCheckoutOriginColumns)
    .orderBy("merchant_checkout_origins.created_at", "desc")
    .orderBy("merchant_checkout_origins.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) {
    query = query.where("merchant_checkout_origins.active", "=", scope.active);
  }

  if (scope.after_checkout_origin_id !== undefined) {
    // Keep the cursor timestamp in PostgreSQL to preserve its full precision.
    const cursor = scopedCheckoutOrigins(db, scope)
      .select([
        "merchant_checkout_origins.created_at",
        "merchant_checkout_origins.id",
      ])
      .where("merchant_checkout_origins.id", "=", scope.after_checkout_origin_id);

    query = query.where(
      sql<boolean>`(merchant_checkout_origins.created_at, merchant_checkout_origins.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function listActiveMerchantCheckoutOrigins(
  db: Kysely<Database>,
  input: MerchantCheckoutOriginScope,
): Promise<string[]> {
  const scope = normalizeMerchantCheckoutOriginScope(input);

  const rows = await scopedCheckoutOrigins(db, scope)
    .select("merchant_checkout_origins.origin")
    .where("merchant_checkout_origins.active", "=", true)
    .orderBy("merchant_checkout_origins.origin", "asc")
    .execute();

  return rows.map((row) => row.origin);
}