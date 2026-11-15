import { type JobQueue, processPayoutJob, publishOutboxJob } from "@software/infra";
import { AppError } from "@software/shared";
import { createPayoutsService, type PayoutsServiceOptions } from "../modules/payouts/index.js";

export interface PayoutsBootstrapOptions extends Pick<PayoutsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
  quoteFee?: PayoutsServiceOptions["quoteFee"];
}

async function unavailableFeePolicy(): Promise<bigint> {
  throw new AppError("service_unavailable", "Payout fee policy is not configured.");
}

export function createConfiguredPayoutsService({
  db,
  queue,
  changes,
  quoteFee = unavailableFeePolicy,
}: PayoutsBootstrapOptions) {
  return createPayoutsService({
    db,
    ...(changes ? { changes } : {}),
    quoteFee,
    async enqueueProcessing(trx, target) {
      const id = await queue.send(
        processPayoutJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          mode: target.mode,
          payoutId: target.payout_id,
        },
        { transaction: trx },
      );
      if (id === null) {
        throw new AppError("service_unavailable", "Payout processing is unavailable.");
      }
    },
    async enqueuePublication(trx) {
      const id = await queue.send(publishOutboxJob, { version: 1 }, { transaction: trx });
      if (id === null) {
        throw new AppError("service_unavailable", "Payout event publication is unavailable.");
      }
    },
  });
}
