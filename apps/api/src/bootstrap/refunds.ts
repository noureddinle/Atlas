import { type JobQueue, processRefundJob, publishOutboxJob } from "@atlas/infra";
import { createRefundsService, type RefundsServiceOptions } from "../modules/refunds/index.js";
import { sendInTransaction } from "./jobs.js";

export interface RefundsBootstrapOptions extends Pick<RefundsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredRefundsService({ db, queue, changes }: RefundsBootstrapOptions) {
  return createRefundsService({
    db,
    ...(changes ? { changes } : {}),
    async enqueueProcessing(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processRefundJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          refundId: target.refund_id,
        },
        "Refund processing is unavailable.",
      );
    },
    async enqueuePublication(trx) {
      await sendInTransaction(
        queue,
        trx,
        publishOutboxJob,
        { version: 1 },
        "Refund event publication is unavailable.",
      );
    },
  });
}
