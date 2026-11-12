import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { type AuditAction, appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import { type BillingAuditInput, billingAuditContext, billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { priceColumns } from "./columns.js";
import { PriceError } from "./errors.js";
import { findPriceById } from "./queries.js";
import type { Price, PriceScope, PriceTarget } from "./types.js";
import { normalizePriceScope } from "./validation.js";

export async function lockPriceMerchant(
  trx: Transaction<Database>,
  scope: PriceScope,
  requireEligible: boolean,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new PriceError("merchant_not_found");
  if (requireEligible && !merchantMayOperate(merchant, scope.mode))
    throw new PriceError("merchant_not_eligible");
}

export async function lockPriceProduct(
  trx: Transaction<Database>,
  scope: PriceScope,
  requireActive: boolean,
): Promise<void> {
  const product = await trx
    .selectFrom("products")
    .select("active")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", scope.product_id)
    .forUpdate()
    .executeTakeFirst();
  if (!product) throw new PriceError("product_not_found");
  if (requireActive && !product.active) throw new PriceError("product_inactive");
}

export async function lockPricePlan(
  trx: Transaction<Database>,
  scope: PriceScope,
  planId: string | null,
  requireActive: boolean,
): Promise<void> {
  if (planId === null) return;
  const plan = await trx
    .selectFrom("plans")
    .select("active")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("product_id", "=", scope.product_id)
    .where("id", "=", planId)
    .forShare()
    .executeTakeFirst();
  if (!plan) throw new PriceError("plan_not_found");
  if (requireActive && !plan.active) throw new PriceError("plan_inactive");
}

/** Lock merchant, product, optional plan, then price. Its parent bindings are immutable. */
export async function lockPriceContext(
  trx: Transaction<Database>,
  input: PriceTarget,
  options: { eligible: boolean; activeParents: boolean },
): Promise<Price> {
  const scope = normalizePriceScope(input);
  const priceId = billingUuid(input.price_id);
  await lockPriceMerchant(trx, scope, options.eligible);
  await lockPriceProduct(trx, scope, options.activeParents);
  const candidate = await findPriceById(trx, { ...scope, price_id: priceId });
  if (!candidate) throw new PriceError("price_not_found");
  await lockPricePlan(trx, scope, candidate.plan_id, options.activeParents);
  const price = await trx
    .selectFrom("product_prices")
    .select(priceColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("product_id", "=", scope.product_id)
    .where("id", "=", priceId)
    .forUpdate()
    .executeTakeFirst();
  if (!price) throw new PriceError("price_not_found");
  return price;
}

export async function auditPrice(
  trx: Transaction<Database>,
  price: Price,
  action: Extract<AuditAction, `price.${string}`>,
  input: BillingAuditInput,
): Promise<void> {
  const context = billingAuditContext(input);
  await appendAuditLog(trx, {
    merchant_id: price.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "price", id: price.id },
    metadata: { ...context.metadata, mode: price.mode },
  });
}
