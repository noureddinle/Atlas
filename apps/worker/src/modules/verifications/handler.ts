import type { ProcessAccountVerificationPayload } from "@software/contract";
import type { JobHandler, JobQueue } from "@software/infra";
import { PermanentJobError, processAccountVerificationJob } from "@software/infra";
import { describeVerificationFailure } from "./errors.js";
import type { VerificationsService } from "./service.js";

export interface VerificationsHandlerOptions {
  service: VerificationsService;
  queue: Pick<JobQueue, "send">;
}
export function createVerificationsHandler({
  service,
  queue,
}: VerificationsHandlerOptions): JobHandler<ProcessAccountVerificationPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      context.signal.throwIfAborted();
      if (result.status === "pending") {
        const id = await queue.send(processAccountVerificationJob, payload, { startAfter: 30 });
        if (id === null) throw new Error("Could not schedule bank verification recovery.");
      }
      context.signal.throwIfAborted();
      context.logger.info(
        {
          merchantId: payload.merchantId,
          mode: payload.mode,
          verificationId: result.verificationId,
          status: result.status,
        },
        "Bank verification job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeVerificationFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mode: payload.mode,
            verificationId: payload.verificationId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Bank verification job could not be processed",
        );
        if (failure.permanent)
          throw new PermanentJobError("Bank verification requires review.", { cause: error });
      }
      throw error;
    }
  };
}
