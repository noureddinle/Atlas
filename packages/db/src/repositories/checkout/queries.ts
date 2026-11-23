import { BillingIntervalCountSchema, BillingIntervalSchema } from "@atlas/contract";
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
  CheckoutLineItemWithTax,
  CheckoutRecurringBilling,
  CheckoutScope,
  CheckoutSession,
  CheckoutSessionDetail,
  CheckoutSessionPage,
  CheckoutSessionTarget,
  ListCheckoutSessionsInput,
  PublicCheckoutSession,
} from "./types.js";

async function lineItems(
  db: Kysely<Database>,
  sessionId: string,
): Promise<CheckoutLineItemWithTax[]> {
  const rows = await db
    .selectFrom("checkout_line_items")
    .leftJoin(
      "checkout_line_item_taxes as tax",
      "tax.checkout_line_item_id",
      "checkout_line_items.id",
    )
    .select(checkoutLineItemColumns.map((column) => `checkout_line_items.${column}` as const))
    .select([
      "tax.tax_rate_id as snapshot_id",
      "tax.display_name as snapshot_name",
      "tax.country as snapshot_country",
      "tax.percentage as snapshot_percentage",
      "tax.inclusive as snapshot_inclusive",
      "tax.taxable_amount_minor as snapshot_base",
      "tax.amount_minor as snapshot_amount",
    ])
    .where("checkout_line_items.checkout_session_id", "=", sessionId)
    .orderBy("checkout_line_items.id", "asc")
    .execute();
  return rows.map(
    ({
      snapshot_id,
      snapshot_name,
      snapshot_country,
      snapshot_percentage,
      snapshot_inclusive,
      snapshot_base,
      snapshot_amount,
      ...item
    }) => {
      if (snapshot_id === null) return { ...item, tax: null };
      if (
        snapshot_name === null ||
        snapshot_country === null ||
        snapshot_percentage === null ||
        snapshot_inclusive === null ||
        snapshot_base === null ||
        snapshot_amount === null
      )
        throw new Error("Incomplete checkout tax snapshot");
      return {
        ...item,
        tax: {
          tax_rate_id: snapshot_id,
          display_name: snapshot_name,
          country: snapshot_country,
          percentage: snapshot_percentage,
          inclusive: snapshot_inclusive,
          taxable_amount_minor: snapshot_base,
          amount_minor: snapshot_amount,
        },
      };
    },
  );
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
    .executeTakeFirst();
  if (!session) return undefined;
  return { ...session, line_items: await lineItems(db, session.id) };
}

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
    .executeTakeFirst();
}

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
    .where("merchants.status", "=", "approved")
    .executeTakeFirst();
}

export async function findPublicCheckoutSessionByTokenHash(
  db: Kysely<Database>,
  publicTokenHash: string,
): Promise<(PublicCheckoutSession & CheckoutScope) | undefined> {
  assertSha256Hex(publicTokenHash, "Checkout token digest");
  const session = await db
    .selectFrom("checkout_sessions")
    .innerJoin("merchants", "merchants.id", "checkout_sessions.merchant_id")
    .leftJoin("invoices as invoice", (join) =>
      join
        .onRef("invoice.id", "=", "checkout_sessions.invoice_id")
        .onRef("invoice.merchant_id", "=", "checkout_sessions.merchant_id")
        .onRef("invoice.currency", "=", "checkout_sessions.currency"),
    )
    // The issued invoice pins its price independently of later subscription changes.
    .leftJoin("product_prices as price", (join) =>
      join
        .onRef("price.id", "=", "invoice.subscription_price_id")
        .onRef("price.merchant_id", "=", "checkout_sessions.merchant_id")
        .onRef("price.currency", "=", "checkout_sessions.currency"),
    )
    .select([
      "checkout_sessions.id",
      "checkout_sessions.merchant_id",
      "checkout_sessions.status",
      "checkout_sessions.amount_minor",
      "checkout_sessions.subtotal_minor",
      "checkout_sessions.discount_minor",
      "checkout_sessions.tax_minor",
      "checkout_sessions.inclusive_tax_minor",
      "checkout_sessions.issuer_vat_status",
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
      sql<boolean>`invoice.subscription_id IS NOT NULL`.as("has_subscription"),
      "price.pricing_type as recurring_pricing_type",
      "price.billing_interval as recurring_interval",
      "price.interval_count as recurring_interval_count",
      sql<boolean>`(checkout_sessions.status IN ('open', 'redirected')
        AND checkout_sessions.expires_at > statement_timestamp())`.as("payable"),
    ])
    .where("checkout_sessions.public_token", "=", publicTokenHash)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where("merchants.status", "=", "approved")
    .executeTakeFirst();
  if (!session) return undefined;
  const {
    payable,
    has_subscription,
    recurring_pricing_type,
    recurring_interval,
    recurring_interval_count,
    ...view
  } = session;
  let recurring: CheckoutRecurringBilling | null = null;
  if (has_subscription) {
    const interval = BillingIntervalSchema.safeParse(recurring_interval);
    const count = BillingIntervalCountSchema.safeParse(recurring_interval_count);
    if (recurring_pricing_type !== "recurring" || !interval.success || !count.success) {
      throw new Error("Incomplete checkout recurring billing terms");
    }
    recurring = { billing_interval: interval.data, interval_count: count.data };
  }
  const items = await lineItems(db, session.id);
  return {
    ...view,
    recurring,
    ...(payable ? {} : { customer_email: null, customer_phone: null, customer_name: null }),
    line_items: items.map(({ name, quantity, unit_amount_minor, image_url, tax }) => ({
      name,
      quantity,
      unit_amount_minor,
      image_url,
      tax,
    })),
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
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
