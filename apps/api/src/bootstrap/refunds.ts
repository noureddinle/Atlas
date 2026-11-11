import type { DatabaseClient } from "@software/db";
import { type JobQueue, processRefundJob, publishOutboxJob } from "@software/infra";
import { AppError } from "@software/shared";
import { createRefundsService } from "../modules/refunds/index.js";

export interface RefundsBootstrapOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredRefundsService({ db, queue }: RefundsBootstrapOptions) {
  return createRefundsService({
    db,
    async enqueueProcessing(trx, target) {
      const id = await queue.send(
        processRefundJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          mode: target.mode,
          refundId: target.refund_id,
        },
        { transaction: trx },
      );
      if (id === null) {
        throw new AppError("service_unavailable", "Refund processing is unavailable.");
      }
    },
    async enqueuePublication(trx) {
      const id = await queue.send(publishOutboxJob, { version: 1 }, { transaction: trx });
      if (id === null) {
        throw new AppError("service_unavailable", "Refund event publication is unavailable.");
      }
    },
  });
}
