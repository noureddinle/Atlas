import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { payoutColumns } from "./columns.js";
import { payoutIdempotencyKey } from "./intent.js";
import type {
  ListMerchantPayoutsInput,
  Payout,
  PayoutPage,
  PayoutReturn,
  PayoutScope,
  PayoutTarget,
} from "./types.js";

function scopedPayouts(db: Kysely<Database>, input: PayoutScope) {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("payouts")
    .select(payoutColumns)
    .where("merchant_id", "=", scope.merchant_id);
}

export function findPayoutById(
  db: Kysely<Database>,
  input: PayoutTarget,
): Promise<Payout | undefined> {
  return scopedPayouts(db, input)
    .where("id", "=", normalizeLedgerUuid(input.payout_id))
    .executeTakeFirst();
}

function scopedPayoutReturns(db: Kysely<Database>, input: PayoutScope) {
  const scope = normalizeLedgerScope(input);

  return db
    .selectFrom("payout_returns")
    .select([
      "payout_id",
      "merchant_id",
      "wallet_id",
      "payment_provider_id",
      "currency",
      "credited_pot_id",
      "amount_minor",
      "provider_return_reference",
      "reason_code",
      "return_transaction_id",
      "returned_at",
      "created_at",
    ])
    .where("merchant_id", "=", scope.merchant_id);
}

export function findPayoutReturnByPayoutId(
  db: Kysely<Database>,
  input: PayoutTarget,
): Promise<PayoutReturn | undefined> {
  return scopedPayoutReturns(db, input)
    .where("payout_id", "=", normalizeLedgerUuid(input.payout_id))
    .executeTakeFirst();
}

export async function listPayoutReturnsByPayoutIds(
  db: Kysely<Database>,
  input: PayoutScope & { payout_ids: readonly string[] },
): Promise<PayoutReturn[]> {
  const query = scopedPayoutReturns(db, input);
  const payoutIds = input.payout_ids.map(normalizeLedgerUuid);

  if (payoutIds.length === 0) return [];

  return query
    .where("payout_id", "in", payoutIds)
    .execute();
}

export function findPayoutByIdempotencyKey(
  db: Kysely<Database>,
  input: PayoutScope & { idempotency_key: string },
): Promise<Payout | undefined> {
  const scope = normalizeLedgerScope(input);
  return scopedPayouts(db, scope)
    .where("idempotency_key", "=", payoutIdempotencyKey(scope, input.idempotency_key))
    .executeTakeFirst();
}

export async function lockPayoutById(
  trx: Transaction<Database>,
  input: PayoutTarget,
): Promise<Payout | undefined> {
  const scope = normalizeLedgerScope(input);
  if (!(await lockMerchantById(trx, scope.merchant_id))) return undefined;
  return scopedPayouts(trx, scope)
    .where("id", "=", normalizeLedgerUuid(input.payout_id))
    .forUpdate()
    .executeTakeFirst();
}

export async function listMerchantPayouts(
  db: Kysely<Database>,
  input: ListMerchantPayoutsInput,
): Promise<PayoutPage> {
  const scope = normalizeLedgerScope(input);
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Payout page limit must be between 1 and 100");
  let query = scopedPayouts(db, scope)
    .orderBy("requested_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_payout_id !== undefined)
    query = query.where(sql<boolean>`
    (payouts.requested_at, payouts.id) < (
      SELECT cursor.requested_at, cursor.id FROM public.payouts AS cursor
      WHERE cursor.id = ${normalizeLedgerUuid(input.after_payout_id)}::uuid
        AND cursor.merchant_id = ${scope.merchant_id}::uuid
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
