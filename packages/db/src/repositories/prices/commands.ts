import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { assertBillingMetadata, billingAuditContext } from "../shared/billing.js";
import { priceColumns } from "./columns.js";
import {
  auditPrice,
  lockPriceContext,
  lockPriceMerchant,
  lockPricePlan,
  lockPriceProduct,
} from "./context.js";
import type { ChangePriceStatusInput, CreatePriceInput, Price, UpdatePriceInput } from "./types.js";
import { normalizeCreatePrice } from "./validation.js";

// The caller owns the transaction and must roll back any thrown error.
export async function createPrice(
  trx: Transaction<Database>,
  input: CreatePriceInput,
): Promise<Price> {
  const values = normalizeCreatePrice(input);
  await lockPriceMerchant(trx, values, true);
  await lockPriceProduct(trx, values, true);
  await lockPricePlan(trx, values, values.plan_id, true);
  const price = await trx
    .insertInto("product_prices")
    .values({
      ...values,
      active: true,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(priceColumns)
    .executeTakeFirstOrThrow();
  await auditPrice(trx, price, "price.created", input);
  return price;
}

export async function updatePrice(
  trx: Transaction<Database>,
  input: UpdatePriceInput,
): Promise<Price> {
  billingAuditContext(input);
  assertBillingMetadata(input.metadata);
  const current = await lockPriceContext(trx, input, { eligible: true, activeParents: false });
  const price = await trx
    .updateTable("product_prices")
    .set({ metadata: input.metadata, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .where("product_id", "=", current.product_id)
    .where("id", "=", current.id)
    .returning(priceColumns)
    .executeTakeFirstOrThrow();
  await auditPrice(trx, price, "price.updated", input);
  return price;
}

export async function changePriceStatus(
  trx: Transaction<Database>,
  input: ChangePriceStatusInput,
): Promise<Price> {
  billingAuditContext(input);
  if (typeof input.active !== "boolean")
    throw new RangeError("Price active status must be a boolean");
  const current = await lockPriceContext(trx, input, {
    eligible: input.active,
    activeParents: input.active,
  });
  if (current.active === input.active) return current;
  const price = await trx
    .updateTable("product_prices")
    .set({ active: input.active, updated_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .where("product_id", "=", current.product_id)
    .where("id", "=", current.id)
    .returning(priceColumns)
    .executeTakeFirstOrThrow();
  await auditPrice(trx, price, input.active ? "price.reactivated" : "price.deactivated", input);
  return price;
}
