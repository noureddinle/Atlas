import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { settlementColumns, settlementLineColumns } from "./columns.js";
import type {
  ListMerchantSettlementsInput,
  Settlement,
  SettlementLine,
  SettlementPage,
  SettlementProviderReference,
  SettlementScope,
  SettlementTarget,
} from "./types.js";
import { prepareSettlementReference } from "./validation.js";

function scopedSettlements(db: Kysely<Database>, input: SettlementScope) {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("settlements")
    .select(settlementColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode);
}
export function findSettlementById(
  db: Kysely<Database>,
  input: SettlementTarget,
): Promise<Settlement | undefined> {
  return scopedSettlements(db, input)
    .where("id", "=", normalizeLedgerUuid(input.settlement_id))
    .executeTakeFirst();
}
export function findSettlementByProviderReference(
  db: Kysely<Database>,
  input: SettlementProviderReference,
): Promise<Settlement | undefined> {
  const scope = prepareSettlementReference(input);
  return scopedSettlements(db, scope)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("provider_reference", "=", scope.provider_reference)
    .executeTakeFirst();
}
// Managed batches are capped at 50 lines. Legacy headers have mode=NULL and are
// deliberately excluded from mode-scoped APIs until their routing is reconciled.
export async function listSettlementLines(
  db: Kysely<Database>,
  input: SettlementTarget,
): Promise<SettlementLine[]> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("settlement_lines")
    .innerJoin("settlements", "settlements.id", "settlement_lines.settlement_id")
    .select(settlementLineColumns.map((column) => `settlement_lines.${column}` as const))
    .where("settlements.id", "=", normalizeLedgerUuid(input.settlement_id))
    .where("settlements.merchant_id", "=", scope.merchant_id)
    .where("settlements.mode", "=", scope.mode)
    .orderBy("settlement_lines.payment_id", "asc")
    .limit(50)
    .execute();
}
export async function listMerchantSettlements(
  db: Kysely<Database>,
  input: ListMerchantSettlementsInput,
): Promise<SettlementPage> {
  const scope = normalizeLedgerScope(input);
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Settlement page limit must be between 1 and 100");
  let query = scopedSettlements(db, scope)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_settlement_id !== undefined)
    query = query.where(sql<boolean>`(settlements.created_at, settlements.id) < (
    SELECT cursor.created_at, cursor.id FROM public.settlements cursor WHERE cursor.id = ${normalizeLedgerUuid(input.after_settlement_id)}::uuid
      AND cursor.merchant_id = ${scope.merchant_id}::uuid AND cursor.mode = ${scope.mode}::public.env_mode)`);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
