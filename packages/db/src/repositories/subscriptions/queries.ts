import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/index.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { assertValidDate, pageLimit } from "../shared/validation.js";
import { subscriptionColumns } from "./columns.js";
import { SubscriptionError } from "./errors.js";
import type {
  ListSubscriptionsInput,
  LockDueSubscriptionsInput,
  Subscription,
  SubscriptionPage,
  SubscriptionScope,
  SubscriptionTarget,
} from "./types.js";
import { assertSubscriptionStatus } from "./validation.js";

function scopedSubscriptions(db: Kysely<Database>, scope: SubscriptionScope) {
  return db
    .selectFrom("subscriptions")
    .where("subscriptions.merchant_id", "=", scope.merchant_id)
    .where("subscriptions.mode", "=", scope.mode);
}

export async function findSubscriptionById(
  db: Kysely<Database>,
  input: SubscriptionTarget,
): Promise<Subscription | undefined> {
  return scopedSubscriptions(db, billingScope(input))
    .select(subscriptionColumns)
    .where("id", "=", billingUuid(input.subscription_id))
    .executeTakeFirst();
}

export async function lockSubscriptionById(
  trx: Transaction<Database>,
  input: SubscriptionTarget,
): Promise<Subscription | undefined> {
  return scopedSubscriptions(trx, billingScope(input))
    .select(subscriptionColumns)
    .where("id", "=", billingUuid(input.subscription_id))
    .forUpdate()
    .executeTakeFirst();
}

export async function listSubscriptions(
  db: Kysely<Database>,
  input: ListSubscriptionsInput,
): Promise<SubscriptionPage> {
  const scope = billingScope(input);
  const limit = pageLimit(input.limit, "Subscriptions");
  let query = scopedSubscriptions(db, scope)
    .select(subscriptionColumns)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.customer_id !== undefined)
    query = query.where("customer_id", "=", billingUuid(input.customer_id));
  if (input.price_id !== undefined)
    query = query.where("price_id", "=", billingUuid(input.price_id));
  if (input.status !== undefined) {
    assertSubscriptionStatus(input.status);
    query = query.where("status", "=", input.status);
  }
  if (input.after_subscription_id !== undefined) {
    const cursor = scopedSubscriptions(db, scope)
      .select(["created_at", "id"])
      .where("id", "=", billingUuid(input.after_subscription_id));
    query = query.where(sql<boolean>`(subscriptions.created_at, subscriptions.id) < (${cursor})`);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

/** Process and advance/cancel each selected row before the caller commits. */
export async function lockDueSubscriptions(
  trx: Transaction<Database>,
  input: LockDueSubscriptionsInput,
): Promise<Subscription[]> {
  assertValidDate(input.as_of, "Subscription due time");
  const scope = billingScope(input);
  if (!(await lockMerchantById(trx, scope.merchant_id)))
    throw new SubscriptionError("merchant_not_found");
  return scopedSubscriptions(trx, scope)
    .select(subscriptionColumns)
    .where("status", "in", ["pending", "active", "past_due"])
    .where("next_invoice_at", "<=", input.as_of)
    .orderBy("next_invoice_at", "asc")
    .orderBy("id", "asc")
    .limit(pageLimit(input.limit, "Due subscriptions"))
    .forUpdate()
    .skipLocked()
    .execute();
}

export async function lockSubscriptionsDueForCancellation(
  trx: Transaction<Database>,
  input: LockDueSubscriptionsInput,
): Promise<Subscription[]> {
  assertValidDate(input.as_of, "Subscription cancellation time");
  const scope = billingScope(input);
  if (!(await lockMerchantById(trx, scope.merchant_id)))
    throw new SubscriptionError("merchant_not_found");
  return scopedSubscriptions(trx, scope)
    .select(subscriptionColumns)
    .where("status", "!=", "canceled")
    .where("cancel_at_period_end", "=", true)
    .where("current_period_end", "<=", input.as_of)
    .orderBy("current_period_end", "asc")
    .orderBy("id", "asc")
    .limit(pageLimit(input.limit, "Subscription cancellations"))
    .forUpdate()
    .skipLocked()
    .execute();
}

export async function lockNextDueSubscriptionScope(
  trx: Transaction<Database>,
  input: { as_of: Date },
): Promise<SubscriptionScope | undefined> {
  assertValidDate(input.as_of, "Subscription due time");

  const due = trx.selectFrom("subscriptions").where((eb) =>
    eb.or([
      eb.and([
        eb("status", "in", ["pending", "active", "past_due"]),
        eb("next_invoice_at", "<=", input.as_of),
      ]),
      eb.and([
        eb("status", "!=", "canceled"),
        eb("cancel_at_period_end", "=", true),
        eb("current_period_end", "<=", input.as_of),
      ]),
    ]),
  );

  const merchant = await trx
    .selectFrom("merchants")
    .select("id")
    .where((eb) =>
      eb.exists(
        due
          .select("subscriptions.id")
          .where(
            "subscriptions.merchant_id",
            "=",
            sql.ref<string>("merchants.id"),
          ),
      ),
    )
    .orderBy("id", "asc")
    .limit(1)
    .forUpdate()
    .skipLocked()
    .executeTakeFirst();

  if (!merchant) return undefined;

  return due
    .select(["merchant_id", "mode"])
    .where("merchant_id", "=", merchant.id)
    .orderBy(
      sql<Date>`least(
        next_invoice_at,
        case when cancel_at_period_end then current_period_end end
      )`,
      "asc",
    )
    .orderBy("id", "asc")
    .limit(1)
    .executeTakeFirst();
}