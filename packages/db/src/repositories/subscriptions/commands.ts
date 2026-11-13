import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { assertBillingMetadata, billingAuditContext } from "../shared/billing.js";
import { assertValidDate } from "../shared/validation.js";
import { resolveTaxConfiguration } from "../tax-rates/configuration.js";
import { subscriptionColumns } from "./columns.js";
import {
  auditSubscription,
  lockRecurringPrice,
  lockSubscriptionContext,
  lockSubscriptionMerchant,
  requireSubscriptionCustomer,
  saveSubscription,
} from "./context.js";
import { SubscriptionError } from "./errors.js";
import type {
  ChangeSubscriptionStatusInput,
  CreateSubscriptionInput,
  Subscription,
  UpdateSubscriptionInput,
} from "./types.js";
import { normalizeCreateSubscription } from "./validation.js";

export async function createSubscription(
  trx: Transaction<Database>,
  input: CreateSubscriptionInput,
): Promise<Subscription> {
  const values = normalizeCreateSubscription(input);
  await lockSubscriptionMerchant(trx, values, true);
  const taxes = await resolveTaxConfiguration(trx, values, input);
  await requireSubscriptionCustomer(trx, values, values.customer_id);
  await lockRecurringPrice(trx, values, values.price_id, values.currency);
  const subscription = await trx
    .insertInto("subscriptions")
    .values({ ...values, ...taxes, status: "pending" })
    .returning(subscriptionColumns)
    .executeTakeFirstOrThrow();
  await auditSubscription(trx, subscription, "subscription.created", input);
  return subscription;
}

export async function updateSubscription(
  trx: Transaction<Database>,
  input: UpdateSubscriptionInput,
): Promise<Subscription> {
  billingAuditContext(input);
  if (input.metadata !== undefined) assertBillingMetadata(input.metadata);
  const hasTaxUpdate =
    input.tax_calculation !== undefined || input.default_tax_rate_id !== undefined;
  if (input.metadata === undefined && !hasTaxUpdate)
    throw new RangeError("Provide a subscription field to update");
  if (hasTaxUpdate) await lockSubscriptionMerchant(trx, input, true);
  const current = await lockSubscriptionContext(trx, input);
  const taxes = hasTaxUpdate ? await resolveTaxConfiguration(trx, current, input, current) : {};
  const subscription = await saveSubscription(trx, current, {
    ...taxes,
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  });
  await auditSubscription(trx, subscription, "subscription.updated", input);
  return subscription;
}

/** Internal billing status only; this does not charge a customer or grant an entitlement. */
export async function changeSubscriptionStatus(
  trx: Transaction<Database>,
  input: ChangeSubscriptionStatusInput,
): Promise<Subscription> {
  billingAuditContext(input);
  if (!["pending", "active", "past_due", "paused"].includes(input.status)) {
    throw new RangeError("Unknown subscription status change");
  }
  if (input.next_invoice_at !== undefined)
    assertValidDate(input.next_invoice_at, "Subscription next invoice time");
  if (input.status === "paused" && input.next_invoice_at !== undefined)
    throw new RangeError("Paused subscriptions cannot have an invoice schedule");
  const current = await lockSubscriptionContext(trx, input);
  if (current.status === "canceled") throw new SubscriptionError("canceled");
  const allowed =
    input.status === current.status ||
    (input.status === "active" && ["pending", "past_due", "paused"].includes(current.status)) ||
    (input.status === "past_due" && current.status === "active") ||
    (input.status === "paused" && ["active", "past_due"].includes(current.status));
  if (!allowed) throw new SubscriptionError("invalid_transition");
  const next =
    input.status === "paused" ? null : (input.next_invoice_at ?? current.next_invoice_at);
  if (input.status !== "paused" && next === null)
    throw new RangeError("Resuming a subscription requires its next invoice time");
  if (current.status === input.status && current.next_invoice_at?.getTime() === next?.getTime())
    return current;
  const subscription = await saveSubscription(trx, current, {
    status: input.status,
    next_invoice_at: next,
  });
  await auditSubscription(
    trx,
    subscription,
    input.status === current.status
      ? "subscription.rescheduled"
      : input.status === "active"
        ? "subscription.activated"
        : input.status === "paused"
          ? "subscription.paused"
          : "subscription.past_due",
    input,
  );
  return subscription;
}
