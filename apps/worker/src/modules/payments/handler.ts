import type { ProcessPaymentPayload } from "@software/contract";
import type { JobHandler, JobQueue } from "@software/infra";
import { PermanentJobError, publishOutboxJob } from "@software/infra";
import { describePaymentFailure } from "./errors.js";
import type { PaymentsService } from "./service.js";

export interface PaymentsHandlerOptions {
  service: PaymentsService;
  queue: Pick<JobQueue, "send">;
}

export function createPaymentsHandler({
  service,
  queue,
}: PaymentsHandlerOptions): JobHandler<ProcessPaymentPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      if (result.eventsCreated > 0) {
        const id = await queue.send(publishOutboxJob, { version: 1 });
        if (id === null) throw new Error("Could not wake payment event publication.");
      }
      context.signal.throwIfAborted();
      context.logger.info(
        {
          merchantId: payload.merchantId,
          mode: payload.mode,
          paymentId: result.paymentId,
          status: result.status,
        },
        "Payment job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describePaymentFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mode: payload.mode,
            paymentId: payload.paymentId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Payment job could not be processed",
        );
        if (failure.permanent) {
          throw new PermanentJobError("Payment job requires review.", { cause: error });
        }
      }
      throw error;
    }
  };
}
