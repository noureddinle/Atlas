import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { billingAuditContext } from "../shared/billing.js";
import { auditSubscription, lockSubscriptionContext, saveSubscription } from "./context.js";
import { SubscriptionError } from "./errors.js";
import type {
  CancelSubscriptionInput,
  SetSubscriptionCancellationInput,
  Subscription,
} from "./types.js";

export async function cancelSubscription(
  trx: Transaction<Database>,
  input: CancelSubscriptionInput,
): Promise<Subscription> {
  billingAuditContext(input);
  const current = await lockSubscriptionContext(trx, input);
  if (current.status === "canceled") return current;
  const subscription = await saveSubscription(trx, current, { status: "canceled" });
  await auditSubscription(trx, subscription, "subscription.canceled", input);
  return subscription;
}

export async function setSubscriptionCancellation(
  trx: Transaction<Database>,
  input: SetSubscriptionCancellationInput,
): Promise<Subscription> {
  billingAuditContext(input);
  if (typeof input.cancel_at_period_end !== "boolean")
    throw new RangeError("Subscription cancellation schedule must be a boolean");
  const current = await lockSubscriptionContext(trx, input);
  if (current.status === "canceled") throw new SubscriptionError("canceled");
  if (current.cancel_at_period_end === input.cancel_at_period_end) return current;
  const subscription = await saveSubscription(trx, current, {
    cancel_at_period_end: input.cancel_at_period_end,
  });
  await auditSubscription(
    trx,
    subscription,
    input.cancel_at_period_end
      ? "subscription.cancellation_scheduled"
      : "subscription.cancellation_cleared",
    input,
  );
  return subscription;
}
