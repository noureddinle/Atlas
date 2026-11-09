import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { assertSha256Hex, pageLimit } from "../shared/validation.js";
import {
  checkoutContactColumns,
  checkoutLineItemColumns,
  checkoutSessionColumns,
} from "./columns.js";
import type {
  CheckoutLineItem,
  CheckoutScope,
  CheckoutSession,
  CheckoutSessionDetail,
  CheckoutSessionPage,
  CheckoutSessionTarget,
  ListCheckoutSessionsInput,
  PublicCheckoutSession,
} from "./types.js";

function lineItems(db: Kysely<Database>, sessionId: string): Promise<CheckoutLineItem[]> {
  return db
    .selectFrom("checkout_line_items")
    .select(checkoutLineItemColumns)
    .where("checkout_session_id", "=", sessionId)
    .orderBy("id", "asc")
    .execute();
}

// Merchant view of one session, including contact prefill and line items.
export async function findCheckoutSessionById(
  db: Kysely<Database>,
  input: CheckoutSessionTarget,
): Promise<CheckoutSessionDetail | undefined> {
  const scope = normalizeLedgerScope(input);
  const session = await db
    .selectFrom("checkout_sessions")
    .select([...checkoutSessionColumns, ...checkoutContactColumns])
    .where("id", "=", normalizeLedgerUuid(input.checkout_session_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
  if (!session) return undefined;
  return { ...session, line_items: await lineItems(db, session.id) };
}

// Worker lookup after a payment outcome: which session (if any) to complete.
export async function findCheckoutSessionByPaymentId(
  db: Kysely<Database>,
  input: CheckoutScope & { payment_id: string },
): Promise<CheckoutSession | undefined> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("checkout_sessions")
    .select(checkoutSessionColumns)
    .where("payment_id", "=", normalizeLedgerUuid(input.payment_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

/** Internal token routing only. Includes the pinned wallet; excludes contact data and secrets. */
export function findCheckoutSessionByTokenHash(
  db: Kysely<Database>,
  publicTokenHash: string,
): Promise<CheckoutSession | undefined> {
  assertSha256Hex(publicTokenHash, "Checkout token digest");
  return db
    .selectFrom("checkout_sessions")
    .innerJoin("merchants", "merchants.id", "checkout_sessions.merchant_id")
    .select(checkoutSessionColumns.map((column) => `checkout_sessions.${column}` as const))
    .where("checkout_sessions.public_token", "=", publicTokenHash)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      eb.or([eb("checkout_sessions.mode", "=", "test"), eb("merchants.status", "=", "approved")]),
    )
    .executeTakeFirst();
}

export async function findPublicCheckoutSessionByTokenHash(
  db: Kysely<Database>,
  publicTokenHash: string,
): Promise<PublicCheckoutSession | undefined> {
  assertSha256Hex(publicTokenHash, "Checkout token digest");
  const session = await db
    .selectFrom("checkout_sessions")
    .innerJoin("merchants", "merchants.id", "checkout_sessions.merchant_id")
    .select([
      "checkout_sessions.id",
      "checkout_sessions.mode",
      "checkout_sessions.status",
      "checkout_sessions.amount_minor",
      "checkout_sessions.currency",
      "checkout_sessions.locale",
      "checkout_sessions.success_url",
      "checkout_sessions.cancel_url",
      "checkout_sessions.branding",
      "checkout_sessions.completed_at",
      "checkout_sessions.expires_at",
      "checkout_sessions.customer_email",
      "checkout_sessions.customer_phone",
      "checkout_sessions.customer_name",
      "merchants.display_name as merchant_display_name",
      "merchants.logo_url as merchant_logo_url",
      sql<boolean>`(checkout_sessions.status IN ('open', 'redirected')
        AND checkout_sessions.expires_at > statement_timestamp())`.as("payable"),
    ])
    .where("checkout_sessions.public_token", "=", publicTokenHash)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      eb.or([eb("checkout_sessions.mode", "=", "test"), eb("merchants.status", "=", "approved")]),
    )
    .executeTakeFirst();
  if (!session) return undefined;
  const { payable, ...view } = session;
  const items = await lineItems(db, session.id);
  return {
    ...view,
    ...(payable ? {} : { customer_email: null, customer_phone: null, customer_name: null }),
    line_items: items.map(({ checkout_session_id: _session, ...item }) => item),
  };
}

export async function listMerchantCheckoutSessions(
  db: Kysely<Database>,
  input: ListCheckoutSessionsInput,
): Promise<CheckoutSessionPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit, "Checkout session");
  let query = db
    .selectFrom("checkout_sessions")
    .select(checkoutSessionColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.status !== undefined) {
    if (!["open", "redirected", "complete", "expired", "canceled"].includes(input.status)) {
      throw new RangeError("Unknown checkout session status");
    }
    query = query.where("status", "=", input.status);
  }
  if (input.after_checkout_session_id !== undefined) {
    query = query.where(sql<boolean>`
      (checkout_sessions.created_at, checkout_sessions.id) < (
        SELECT cursor.created_at, cursor.id FROM public.checkout_sessions AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_checkout_session_id)}::uuid
          AND cursor.merchant_id = ${scope.merchant_id}::uuid
          AND cursor.mode = ${scope.mode}::public.env_mode
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
