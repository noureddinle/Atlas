import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPaymentById } from "../payments/queries.js";
import { qualifiedRefundColumns } from "./columns.js";
import { refundIdempotencyKey } from "./intent.js";
import type {
  ListMerchantRefundsInput,
  Refund,
  RefundPage,
  RefundScope,
  RefundTarget,
} from "./types.js";

function scopedRefunds(db: Kysely<Database>, input: RefundScope) {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("refunds")
    .innerJoin("payments", "payments.id", "refunds.payment_id")
    .select(qualifiedRefundColumns)
    .where("payments.merchant_id", "=", scope.merchant_id)
    .where("payments.mode", "=", scope.mode);
}
// Legacy rows remain readable through their stored owning payment. Nullable
// reservation metadata is never inferred or adopted by the command workflow.
export function findRefundById(
  db: Kysely<Database>,
  input: RefundTarget,
): Promise<Refund | undefined> {
  return scopedRefunds(db, input)
    .where("refunds.id", "=", normalizeLedgerUuid(input.refund_id))
    .executeTakeFirst();
}
export function findRefundByIdempotencyKey(
  db: Kysely<Database>,
  input: RefundScope & { idempotency_key: string },
): Promise<Refund | undefined> {
  const scope = normalizeLedgerScope(input);
  return scopedRefunds(db, scope)
    .where("refunds.idempotency_key", "=", refundIdempotencyKey(scope, input.idempotency_key))
    .executeTakeFirst();
}
export async function lockRefundById(
  trx: Transaction<Database>,
  input: RefundTarget,
): Promise<Refund | undefined> {
  const scope = normalizeLedgerScope(input);
  if (!(await lockMerchantById(trx, scope.merchant_id))) return undefined;
  const existing = await findRefundById(trx, input);
  if (!existing || !(await lockPaymentById(trx, { ...scope, payment_id: existing.payment_id })))
    return undefined;
  return scopedRefunds(trx, scope)
    .where("refunds.id", "=", existing.id)
    .forUpdate("refunds")
    .executeTakeFirst();
}
export async function listMerchantRefunds(
  db: Kysely<Database>,
  input: ListMerchantRefundsInput,
): Promise<RefundPage> {
  const scope = normalizeLedgerScope(input);
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Refund page limit must be between 1 and 100");
  let query = scopedRefunds(db, scope)
    .orderBy("refunds.created_at", "desc")
    .orderBy("refunds.id", "desc")
    .limit(limit + 1);
  if (input.payment_id !== undefined)
    query = query.where("refunds.payment_id", "=", normalizeLedgerUuid(input.payment_id));
  if (input.after_refund_id !== undefined)
    query = query.where(sql<boolean>`(refunds.created_at, refunds.id) < (
    SELECT cursor.created_at, cursor.id FROM public.refunds cursor JOIN public.payments owner ON owner.id = cursor.payment_id
      WHERE cursor.id = ${normalizeLedgerUuid(input.after_refund_id)}::uuid AND owner.merchant_id = ${scope.merchant_id}::uuid AND owner.mode = ${scope.mode}::public.env_mode
      ${input.payment_id === undefined ? sql`` : sql`AND cursor.payment_id = ${normalizeLedgerUuid(input.payment_id)}::uuid`})`);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
