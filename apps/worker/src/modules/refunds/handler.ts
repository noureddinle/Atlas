import type { ProcessRefundPayload } from "@software/contract";
import type { JobHandler, JobQueue } from "@software/infra";
import { PermanentJobError, processRefundJob, publishOutboxJob } from "@software/infra";
import { describeRefundFailure } from "./errors.js";
import type { RefundsService } from "./service.js";

export interface RefundsHandlerOptions {
  service: RefundsService;
  queue: Pick<JobQueue, "send">;
}

export function createRefundsHandler({
  service,
  queue,
}: RefundsHandlerOptions): JobHandler<ProcessRefundPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      if (result.eventsCreated > 0) {
        const id = await queue.send(publishOutboxJob, { version: 1 });
        if (id === null) throw new Error("Could not wake refund event publication.");
      }
      if (result.status === "pending") {
        const id = await queue.send(processRefundJob, payload, { startAfter: 30 });
        if (id === null) throw new Error("Could not schedule refund recovery.");
      }
      context.signal.throwIfAborted();
      context.logger.info(
        {
          merchantId: payload.merchantId,
          mode: payload.mode,
          refundId: result.refundId,
          status: result.status,
        },
        "Refund job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeRefundFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mode: payload.mode,
            refundId: payload.refundId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Refund job could not be processed",
        );
        if (failure.permanent) {
          throw new PermanentJobError("Refund job requires review.", { cause: error });
        }
      }
      throw error;
    }
  };
}
