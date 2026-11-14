import { type JobQueue, processPaymentJob } from "@software/infra";
import { AppError } from "@software/shared";
import {
  createPaymentsService,
  type PaymentsServiceOptions,
} from "../modules/payments/index.js";

export interface PaymentsBootstrapOptions
  extends Pick<PaymentsServiceOptions, "db" | "changes"> {
  queue: Pick<JobQueue, "send">;
}

export function createConfiguredPaymentsService({
  db,
  queue,
  changes,
}: PaymentsBootstrapOptions) {
  return createPaymentsService({
    db,
    ...(changes ? { changes } : {}),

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
        throw new AppError(
          "service_unavailable",
          "Payment processing is unavailable.",
        );
      }
    },
  });
}