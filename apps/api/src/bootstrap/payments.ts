import { type JobQueue, processPaymentJob } from "@atlas/infra";
import { createPaymentsService, type PaymentsServiceOptions } from "../modules/payments/index.js";
import { sendInTransaction } from "./jobs.js";

export interface PaymentsBootstrapOptions extends Pick<PaymentsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredPaymentsService({ db, queue, changes }: PaymentsBootstrapOptions) {
  return createPaymentsService({
    db,
    ...(changes ? { changes } : {}),

    async enqueueProcessing(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processPaymentJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          paymentId: target.payment_id,
        },
        "Payment processing is unavailable.",
      );
    },
  });
}
