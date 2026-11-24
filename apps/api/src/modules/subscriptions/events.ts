import type { Subscription } from "@atlas/contract";
import { appendOutboxEvent, type DatabaseTransaction } from "@atlas/db";

export async function appendSubscriptionStatusEvent(
  trx: DatabaseTransaction,
  subscription: Subscription,
  previousStatus: string,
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
    merchant_id: subscription.merchantId,
    type,
    data: { subscription },
  });
  return true;
}
