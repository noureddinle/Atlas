import type { FeesConfig } from "@atlas/config";
import {
  type JobQueue,
  processPayoutJob,
  publishOutboxJob,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import {
  createPayoutsService,
  type PayoutsServiceOptions,
} from "../modules/payouts/index.js";
import { createPayoutFeePolicy } from "./fees.js";

export interface PayoutsBootstrapOptions
  extends Pick<PayoutsServiceOptions, "db" | "changes"> {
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
      const id = await queue.send(
        processPayoutJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          payoutId: target.payout_id,
        },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError(
          "service_unavailable",
          "Payout processing is unavailable.",
        );
      }
    },

    async enqueuePublication(trx) {
      const id = await queue.send(
        publishOutboxJob,
        { version: 1 },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError(
          "service_unavailable",
          "Payout event publication is unavailable.",
        );
      }
    },
  });
}