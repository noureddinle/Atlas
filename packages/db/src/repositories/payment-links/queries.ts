import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { pageLimit } from "../shared/validation.js";
import { paymentLinkColumns } from "./columns.js";
import type {
  ListPaymentLinksInput,
  PaymentLink,
  PaymentLinkPage,
  PaymentLinkTarget,
  PublicPaymentLink,
} from "./types.js";
import { assertPaymentLinkSlug } from "./validation.js";

export async function findPaymentLinkById(
  db: Kysely<Database>,
  input: PaymentLinkTarget,
): Promise<PaymentLink | undefined> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("payment_links")
    .select(paymentLinkColumns)
    .where("id", "=", normalizeLedgerUuid(input.payment_link_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

// Public payment page (pay.example.ma/l/<slug>). Returns nothing unless the
// link is active, unexpired and its merchant may currently accept payments in
// the link's mode. Treat "not found" and "unavailable" the same in the UI.
function publicPaymentLinkQuery(db: Kysely<Database>, slug: string) {
  assertPaymentLinkSlug(slug);
  return db
    .selectFrom("payment_links")
    .innerJoin("merchants", "merchants.id", "payment_links.merchant_id")
    .select([
      "payment_links.id",
      "payment_links.merchant_id",
      "payment_links.mode",
      "payment_links.slug",
      "payment_links.title",
      "payment_links.amount_minor",
      "payment_links.tax_calculation",
      "payment_links.default_tax_rate_id",
      "payment_links.currency",
      "payment_links.expires_at",
      "merchants.display_name as merchant_display_name",
      "merchants.logo_url as merchant_logo_url",
    ])
    .where("payment_links.slug", "=", slug)
    .where("payment_links.active", "=", true)
    .where((eb) =>
      eb.or([
        eb("payment_links.expires_at", "is", null),
        eb("payment_links.expires_at", ">", sql<Date>`statement_timestamp()`),
      ]),
    )
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      eb.or([eb("payment_links.mode", "=", "test"), eb("merchants.status", "=", "approved")]),
    );
}

export async function findPublicPaymentLinkBySlug(
  db: Kysely<Database>,
  slug: string,
): Promise<PublicPaymentLink | undefined> {
  return publicPaymentLinkQuery(db, slug).executeTakeFirst();
}

/** Lock merchant first, then recheck and hold the public link through checkout creation. */
export async function lockPublicPaymentLinkBySlug(
  trx: Transaction<Database>,
  slug: string,
): Promise<PublicPaymentLink | undefined> {
  const link = await findPublicPaymentLinkBySlug(trx, slug);
  if (!link || !(await lockMerchantById(trx, link.merchant_id))) return undefined;
  return publicPaymentLinkQuery(trx, slug).forShare("payment_links").executeTakeFirst();
}

export async function listMerchantPaymentLinks(
  db: Kysely<Database>,
  input: ListPaymentLinksInput,
): Promise<PaymentLinkPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit, "Payment link");
  let query = db
    .selectFrom("payment_links")
    .select(paymentLinkColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_payment_link_id !== undefined) {
    query = query.where(sql<boolean>`
      (payment_links.created_at, payment_links.id) < (
        SELECT cursor.created_at, cursor.id FROM public.payment_links AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_payment_link_id)}::uuid
          AND cursor.merchant_id = ${scope.merchant_id}::uuid
          AND cursor.mode = ${scope.mode}::public.env_mode
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
