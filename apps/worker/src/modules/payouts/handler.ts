import type { ProcessPayoutPayload } from "@software/contract";
import type { JobHandler, JobQueue } from "@software/infra";
import { PermanentJobError, processPayoutJob, publishOutboxJob } from "@software/infra";
import { describePayoutFailure } from "./errors.js";
import type { PayoutsService } from "./service.js";

export interface PayoutsHandlerOptions {
  service: PayoutsService;
  queue: Pick<JobQueue, "send">;
}

export function createPayoutsHandler({
  service,
  queue,
}: PayoutsHandlerOptions): JobHandler<ProcessPayoutPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      if (result.eventsCreated > 0) {
        const id = await queue.send(publishOutboxJob, { version: 1 });
        if (id === null) throw new Error("Could not wake payout event publication.");
      }
      if (result.status === "pending") {
        const id = await queue.send(processPayoutJob, payload, { startAfter: 30 });
        if (id === null) throw new Error("Could not schedule payout recovery.");
      }
      context.signal.throwIfAborted();
      context.logger.info(
        {
          merchantId: payload.merchantId,
          mode: payload.mode,
          payoutId: result.payoutId,
          status: result.status,
        },
        "Payout job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describePayoutFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mode: payload.mode,
            payoutId: payload.payoutId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Payout job could not be processed",
        );
        if (failure.permanent)
          throw new PermanentJobError("Payout job requires review.", { cause: error });
      }
      throw error;
    }
  };
}
