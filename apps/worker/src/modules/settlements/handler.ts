import type { ImportSettlementPayload } from "@software/contract";
import type { JobHandler, JobQueue } from "@software/infra";
import { PermanentJobError, publishOutboxJob } from "@software/infra";
import { describeSettlementFailure } from "./errors.js";
import type { SettlementsService } from "./service.js";

export interface SettlementsHandlerOptions {
  service: SettlementsService;
  queue: Pick<JobQueue, "send">;
}
export function createSettlementsHandler({
  service,
  queue,
}: SettlementsHandlerOptions): JobHandler<ImportSettlementPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      if (result.eventsCreated > 0) {
        const id = await queue.send(publishOutboxJob, { version: 1 });
        if (id === null) throw new Error("Could not wake settlement event publication.");
      }
      context.signal.throwIfAborted();
      context.logger.info(
        {
          merchantId: payload.merchantId,
          mode: payload.mode,
          settlementId: result.settlementId,
          replayed: result.replayed,
        },
        "Settlement imported",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeSettlementFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mode: payload.mode,
            paymentProviderId: payload.paymentProviderId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Settlement import could not be processed",
        );
        if (failure.permanent)
          throw new PermanentJobError("Settlement import requires review.", { cause: error });
      }
      throw error;
    }
  };
}
