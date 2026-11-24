import { appendOutboxEvent, type DatabaseTransaction, type Subscription } from "@atlas/db";
import { toSubscriptionDto } from "./mappers.js";

export async function appendSubscriptionStatusEvent(
  trx: DatabaseTransaction,
  subscription: Subscription,
  previousStatus: Subscription["status"],
): Promise<boolean> {
  if (subscription.status === previousStatus) return false;
  const type =
    subscription.status === "active"
      ? "subscription.activated"
      : subscription.status === "past_due"
        ? "subscription.past_due"
        : subscription.status === "canceled"
          ? "subscription.canceled"
          : null;
  if (type === null) return false;
  await appendOutboxEvent(trx, {
    merchant_id: subscription.merchant_id,
    type,
    data: { subscription: toSubscriptionDto(subscription) },
  });
  return true;
}
