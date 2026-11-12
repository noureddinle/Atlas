import type { Transaction, Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import {
  assertBillingPeriod,
  assertBillingQuantity,
  billingAuditContext,
  billingUuid,
} from "../shared/billing.js";
import { assertValidDate } from "../shared/validation.js";
import {
  auditSubscription,
  lockRecurringPrice,
  lockSubscriptionContext,
  saveSubscription,
} from "./context.js";
import { SubscriptionError } from "./errors.js";
import type { AdvanceSubscriptionPeriodInput, Subscription } from "./types.js";

/** The caller calculates calendar boundaries from the stable UTC billing anchor. */
export async function advanceSubscriptionPeriod(
  trx: Transaction<Database>,
  input: AdvanceSubscriptionPeriodInput,
): Promise<Subscription> {
  billingAuditContext(input);
  assertValidDate(input.expected_period_start, "Expected subscription period start");
  assertValidDate(input.current_period_end, "Subscription period end");
  assertValidDate(input.next_invoice_at, "Subscription next invoice time");
  if (input.quantity !== undefined) assertBillingQuantity(input.quantity);
  const priceId = input.price_id === undefined ? undefined : billingUuid(input.price_id);
  const current = await lockSubscriptionContext(trx, input, true);
  if (current.current_period_start.getTime() !== input.expected_period_start.getTime())
    throw new SubscriptionError("period_conflict");
  if (current.cancel_at_period_end) throw new SubscriptionError("cancellation_scheduled");
  if (current.status !== "active") throw new SubscriptionError("invalid_transition");
  assertBillingPeriod(current.current_period_end, input.current_period_end);
  const changes: Updateable<Database["subscriptions"]> = {
    current_period_start: current.current_period_end,
    current_period_end: input.current_period_end,
    next_invoice_at: input.next_invoice_at,
    quantity: input.quantity ?? current.quantity,
  };
  if (priceId !== undefined && priceId !== current.price_id) {
    await lockRecurringPrice(trx, current, priceId, current.currency);
    changes.price_id = priceId;
  }
  const subscription = await saveSubscription(trx, current, changes);
  await auditSubscription(trx, subscription, "subscription.period_advanced", input);
  return subscription;
}
