import type { Transaction, Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import { type AuditAction, appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import {
  type BillingAuditInput,
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { subscriptionColumns } from "./columns.js";
import { SubscriptionError } from "./errors.js";
import { lockSubscriptionById } from "./queries.js";
import type { Subscription, SubscriptionScope, SubscriptionTarget } from "./types.js";

export async function lockSubscriptionMerchant(
  trx: Transaction<Database>,
  scope: SubscriptionScope,
  eligible = false,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new SubscriptionError("merchant_not_found");
  if (eligible && !merchantMayOperate(merchant, scope.mode))
    throw new SubscriptionError("merchant_not_eligible");
}

export async function lockSubscriptionContext(
  trx: Transaction<Database>,
  input: SubscriptionTarget,
  eligible = false,
): Promise<Subscription> {
  const scope = billingScope(input);
  await lockSubscriptionMerchant(trx, scope, eligible);
  const row = await lockSubscriptionById(trx, {
    ...scope,
    subscription_id: billingUuid(input.subscription_id),
  });
  if (!row) throw new SubscriptionError("subscription_not_found");
  return row;
}

export async function requireSubscriptionCustomer(
  trx: Transaction<Database>,
  scope: SubscriptionScope,
  customerId: string,
): Promise<void> {
  const row = await trx
    .selectFrom("customers")
    .select("anonymized_at")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", customerId)
    .forShare()
    .executeTakeFirst();
  if (!row || row.anonymized_at !== null) throw new SubscriptionError("customer_not_eligible");
}

export async function lockRecurringPrice(
  trx: Transaction<Database>,
  scope: SubscriptionScope,
  priceId: string,
  currency: string,
): Promise<void> {
  const price = await trx
    .selectFrom("product_prices")
    .select(["id", "product_id", "plan_id", "pricing_type"])
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("currency", "=", currency)
    .where("id", "=", priceId)
    .executeTakeFirst();
  if (price?.pricing_type !== "recurring") throw new SubscriptionError("price_not_eligible");
  const product = await trx
    .selectFrom("products")
    .select("id")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", price.product_id)
    .where("active", "=", true)
    .forShare()
    .executeTakeFirst();
  if (!product) throw new SubscriptionError("price_not_eligible");
  if (price.plan_id !== null) {
    const plan = await trx
      .selectFrom("plans")
      .select("id")
      .where("merchant_id", "=", scope.merchant_id)
      .where("mode", "=", scope.mode)
      .where("product_id", "=", price.product_id)
      .where("id", "=", price.plan_id)
      .where("active", "=", true)
      .forShare()
      .executeTakeFirst();
    if (!plan) throw new SubscriptionError("price_not_eligible");
  }
  const active = await trx
    .selectFrom("product_prices")
    .select("id")
    .where("id", "=", price.id)
    .where("active", "=", true)
    .forShare()
    .executeTakeFirst();
  if (!active) throw new SubscriptionError("price_not_eligible");
}

export function saveSubscription(
  trx: Transaction<Database>,
  current: Subscription,
  changes: Updateable<Database["subscriptions"]>,
): Promise<Subscription> {
  return trx
    .updateTable("subscriptions")
    .set(changes)
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .where("id", "=", current.id)
    .returning(subscriptionColumns)
    .executeTakeFirstOrThrow();
}

export function auditSubscription(
  trx: Transaction<Database>,
  subscription: Subscription,
  action: Extract<AuditAction, `subscription.${string}`>,
  input: BillingAuditInput,
): Promise<unknown> {
  const context = billingAuditContext(input);
  return appendAuditLog(trx, {
    merchant_id: subscription.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "subscription", id: subscription.id },
    metadata: { ...context.metadata, mode: subscription.mode },
  });
}
