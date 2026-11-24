import {
  cancelSubscription,
  type DatabaseTransaction,
  type LockDueSubscriptionsInput,
  lockSubscriptionsDueForCancellation,
} from "@atlas/db";
import { appendSubscriptionStatusEvent } from "./events.js";

export async function cancelDueSubscriptions(
  trx: DatabaseTransaction,
  input: LockDueSubscriptionsInput,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();

  const limit = input.limit ?? 100;
  const subscriptions = await lockSubscriptionsDueForCancellation(trx, {
    ...input,
    limit,
  });

  for (const subscription of subscriptions) {
    signal?.throwIfAborted();

    const canceled = await cancelSubscription(trx, {
      merchant_id: subscription.merchant_id,
      subscription_id: subscription.id,
      actor: { kind: "system", name: "scheduler" },
    });
    await appendSubscriptionStatusEvent(trx, canceled, subscription.status);
  }

  signal?.throwIfAborted();

  return {
    canceledCount: subscriptions.length,
    batchFull: subscriptions.length === limit,
  };
}
