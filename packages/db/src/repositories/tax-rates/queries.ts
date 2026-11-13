import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { taxRateColumns } from "./columns.js";
import type {
  ListTaxRatesInput,
  TaxRate,
  TaxRatePage,
  TaxRateScope,
  TaxRateTarget,
} from "./types.js";
import {
  normalizeTaxRateListInput,
  normalizeTaxRateTarget,
} from "./validation.js";

function scopedTaxRates(
  db: Kysely<Database>,
  scope: TaxRateScope,
) {
  return db
    .selectFrom("tax_rates")
    .where("tax_rates.merchant_id", "=", scope.merchant_id)
    .where("tax_rates.mode", "=", scope.mode);
}

function taxRateByIdQuery(
  db: Kysely<Database>,
  input: TaxRateTarget,
) {
  const target = normalizeTaxRateTarget(input);

  return scopedTaxRates(db, target)
    .select(taxRateColumns)
    .where("tax_rates.id", "=", target.tax_rate_id);
}

export async function findTaxRateById(
  db: Kysely<Database>,
  input: TaxRateTarget,
): Promise<TaxRate | undefined> {
  return taxRateByIdQuery(db, input).executeTakeFirst();
}

export async function lockTaxRateById(
  trx: Transaction<Database>,
  input: TaxRateTarget,
): Promise<TaxRate | undefined> {
  return taxRateByIdQuery(trx, input)
    .forUpdate()
    .executeTakeFirst();
}

export async function lockTaxRateForBilling(
  trx: Transaction<Database>,
  input: TaxRateTarget,
): Promise<TaxRate | undefined> {
  return taxRateByIdQuery(trx, input)
    .forShare()
    .executeTakeFirst();
}

export async function listTaxRates(
  db: Kysely<Database>,
  input: ListTaxRatesInput,
): Promise<TaxRatePage> {
  const scope = normalizeTaxRateListInput(input);

  let query = scopedTaxRates(db, scope)
    .select(taxRateColumns)
    .orderBy("tax_rates.created_at", "desc")
    .orderBy("tax_rates.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) {
    query = query.where("tax_rates.active", "=", scope.active);
  }

  if (scope.after_tax_rate_id !== undefined) {
    const cursor = scopedTaxRates(db, scope)
      .select(["tax_rates.created_at", "tax_rates.id"])
      .where("tax_rates.id", "=", scope.after_tax_rate_id);

    query = query.where(
      sql<boolean>`(tax_rates.created_at, tax_rates.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor:
      rows.length > scope.limit
        ? (items.at(-1)?.id ?? null)
        : null,
  };
}