import type { DatabaseClient } from "@software/db";
import { type JobQueue, processPaymentJob } from "@software/infra";
import { AppError } from "@software/shared";
import { createPaymentsService } from "../modules/payments/index.js";

export interface PaymentsBootstrapOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredPaymentsService({ db, queue }: PaymentsBootstrapOptions) {
  return createPaymentsService({
    db,
    async enqueueProcessing(trx, target) {
      const id = await queue.send(
        processPaymentJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          mode: target.mode,
          paymentId: target.payment_id,
        },
        { transaction: trx },
      );
      if (id === null) {
        throw new AppError("service_unavailable", "Payment processing is unavailable.");
      }
    },
  });
}
