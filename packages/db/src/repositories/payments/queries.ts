import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockInvoiceContext } from "../invoices/context.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { paymentColumns, paymentEventColumns } from "./columns.js";
import { paymentIdempotencyKey } from "./intent.js";
import type {
  ListMerchantPaymentsInput,
  ListPaymentEventsInput,
  Payment,
  PaymentEventPage,
  PaymentOrderReference,
  PaymentPage,
  PaymentScope,
  PaymentTarget,
} from "./types.js";

function scopedPayments(db: Kysely<Database>, input: PaymentScope) {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("payments")
    .select(paymentColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode);
}
export function findPaymentById(
  db: Kysely<Database>,
  input: PaymentTarget,
): Promise<Payment | undefined> {
  return scopedPayments(db, input)
    .where("id", "=", normalizeLedgerUuid(input.payment_id))
    .executeTakeFirst();
}
export function findPaymentByIdempotencyKey(
  db: Kysely<Database>,
  input: PaymentScope & { idempotency_key: string },
): Promise<Payment | undefined> {
  const scope = normalizeLedgerScope(input);
  return scopedPayments(db, scope)
    .where("idempotency_key", "=", paymentIdempotencyKey(scope, input.idempotency_key))
    .executeTakeFirst();
}
// Caller resolves merchant/mode from trusted stored gateway routing, not an
// unsigned callback field. This read alone does not authenticate a callback.
export function findPaymentByOrderReference(
  db: Kysely<Database>,
  input: PaymentOrderReference,
): Promise<Payment | undefined> {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.order_ref !== "string" || !/^[!-~]{1,255}$/.test(input.order_ref))
    throw new RangeError("Invalid payment order reference");
  return scopedPayments(db, input)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("order_ref", "=", input.order_ref)
    .executeTakeFirst();
}
export async function lockPaymentById(
  trx: Transaction<Database>,
  input: PaymentTarget,
): Promise<Payment | undefined> {
  const scope = normalizeLedgerScope(input);
  if (!(await lockMerchantById(trx, scope.merchant_id))) return undefined;
  const origin = await scopedPayments(trx, scope)
    .select("invoice_id")
    .where("id", "=", normalizeLedgerUuid(input.payment_id))
    .executeTakeFirst();
  if (origin?.invoice_id)
    await lockInvoiceContext(trx, { ...scope, invoice_id: origin.invoice_id });
  return scopedPayments(trx, scope)
    .where("id", "=", normalizeLedgerUuid(input.payment_id))
    .forUpdate()
    .executeTakeFirst();
}
function pageLimit(value: number | undefined) {
  const limit = value ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Payment page limit must be between 1 and 100");
  return limit;
}
export async function listMerchantPayments(
  db: Kysely<Database>,
  input: ListMerchantPaymentsInput,
): Promise<PaymentPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit);
  let query = scopedPayments(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_payment_id !== undefined)
    query = query.where(sql<boolean>`
    (payments.created_at, payments.id) < (
      SELECT cursor.created_at, cursor.id FROM public.payments AS cursor
      WHERE cursor.id = ${normalizeLedgerUuid(input.after_payment_id)}::uuid
        AND cursor.merchant_id = ${scope.merchant_id}::uuid AND cursor.mode = ${scope.mode}::public.env_mode
    )`);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
export async function listPaymentEvents(
  db: Kysely<Database>,
  input: ListPaymentEventsInput,
): Promise<PaymentEventPage> {
  const scope = normalizeLedgerScope(input);
  const limit = pageLimit(input.limit);
  let query = db
    .selectFrom("payment_events")
    .innerJoin("payments", "payments.id", "payment_events.payment_id")
    .select(paymentEventColumns.map((column) => `payment_events.${column}` as const))
    .where("payments.id", "=", normalizeLedgerUuid(input.payment_id))
    .where("payments.merchant_id", "=", scope.merchant_id)
    .where("payments.mode", "=", scope.mode)
    .orderBy("payment_events.id", "asc")
    .limit(limit + 1);
  if (input.after_event_id !== undefined) {
    if (typeof input.after_event_id !== "bigint" || input.after_event_id <= 0n)
      throw new RangeError("Payment event cursor must be a positive bigint");
    const cursor = await query
      .clearSelect()
      .select("payment_events.id")
      .where("payment_events.id", "=", input.after_event_id)
      .executeTakeFirst();
    if (!cursor) return { items: [], next_cursor: null };
    query = query.where("payment_events.id", ">", input.after_event_id);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

export function findPaymentForCallback(
  db: Kysely<Database>,
  paymentId: string,
): Promise<Payment | undefined> {
  return db
    .selectFrom("payments")
    .select(paymentColumns)
    .where("id", "=", normalizeLedgerUuid(paymentId))
    .executeTakeFirst();
}
