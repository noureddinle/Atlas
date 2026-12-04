import type { FeesConfig } from "@atlas/config";
import { type JobQueue, processPayoutJob, publishOutboxJob } from "@atlas/infra";
import { createPayoutsService, type PayoutsServiceOptions } from "../modules/payouts/index.js";
import { createPayoutFeePolicy } from "./fees.js";
import { sendInTransaction } from "./jobs.js";

export interface PayoutsBootstrapOptions extends Pick<PayoutsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
  config?: FeesConfig;
  quoteFee?: PayoutsServiceOptions["quoteFee"];
}

export function createConfiguredPayoutsService({
  db,
  queue,
  changes,
  config,
  quoteFee,
}: PayoutsBootstrapOptions) {
  return createPayoutsService({
    db,
    ...(changes ? { changes } : {}),
    quoteFee: quoteFee ?? createPayoutFeePolicy(config),

    async enqueueProcessing(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processPayoutJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          payoutId: target.payout_id,
        },
        "Payout processing is unavailable.",
      );
    },

    async enqueuePublication(trx) {
      await sendInTransaction(
        queue,
        trx,
        publishOutboxJob,
        { version: 1 },
        "Payout event publication is unavailable.",
      );
    },
  });
}
