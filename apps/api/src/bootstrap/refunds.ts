import { type JobQueue, processRefundJob, publishOutboxJob } from "@software/infra";
import { AppError } from "@software/shared";
import { createRefundsService, type RefundsServiceOptions } from "../modules/refunds/index.js";

export interface RefundsBootstrapOptions extends Pick<RefundsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredRefundsService({ db, queue, changes }: RefundsBootstrapOptions) {
  return createRefundsService({
    db,
    ...(changes ? { changes } : {}),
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
