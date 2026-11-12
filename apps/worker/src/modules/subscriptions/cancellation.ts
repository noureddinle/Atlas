import {
  cancelSubscription,
  type DatabaseTransaction,
  type LockDueSubscriptionsInput,
  lockSubscriptionsDueForCancellation,
} from "@software/db";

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

    await cancelSubscription(trx, {
      merchant_id: subscription.merchant_id,
      mode: subscription.mode,
      subscription_id: subscription.id,
      actor: { kind: "system", name: "scheduler" },
    });
  }

  signal?.throwIfAborted();

  return {
    canceledCount: subscriptions.length,
    batchFull: subscriptions.length === limit,
  };
}