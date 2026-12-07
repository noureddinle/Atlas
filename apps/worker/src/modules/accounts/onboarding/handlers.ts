import type {
  ProcessAccountApplicationPayload,
  ProcessMainAccountOpeningPayload,
} from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  PermanentJobError,
  processMainAccountOpeningJob,
  relayOutboxJob,
} from "@atlas/infra";
import type { AccountApplicationsProcessor } from "./applications.js";
import { describeOnboardingFailure } from "./errors.js";
import type { MainAccountOpeningsProcessor } from "./openings.js";

export interface AccountApplicationsHandlerOptions {
  processor: AccountApplicationsProcessor;
  queue: Pick<JobQueue, "send">;
}

/** Undecided applications are polled again by the recovery job. */
export function createAccountApplicationsHandler({
  processor,
  queue,
}: AccountApplicationsHandlerOptions): JobHandler<ProcessAccountApplicationPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.eventsCreated > 0) {
        const id = await queue.send(relayOutboxJob, { version: 1 });
        if (id === null) throw new Error("Could not wake application event publication.");
      }

      context.logger.info(
        {
          merchantId: payload.merchantId,
          applicationId: result.applicationId,
          status: result.status,
        },
        "Account application job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeOnboardingFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            applicationId: payload.applicationId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Account application job could not be processed",
        );
        if (failure.permanent) {
          throw new PermanentJobError("Account application requires review.", { cause: error });
        }
      }

      throw error;
    }
  };
}

export interface MainAccountOpeningsHandlerOptions {
  processor: MainAccountOpeningsProcessor;
  queue: Pick<JobQueue, "send">;
}

export function createMainAccountOpeningsHandler({
  processor,
  queue,
}: MainAccountOpeningsHandlerOptions): JobHandler<ProcessMainAccountOpeningPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.status === "pending") {
        await queue.send(processMainAccountOpeningJob, payload, {
          singletonKey: payload.mainAccountOpeningId.toLowerCase(),
          singletonSeconds: 60,
          singletonNextSlot: true,
          startAfter: 30,
        });
      }

      context.logger.info(
        {
          merchantId: payload.merchantId,
          mainAccountOpeningId: result.mainAccountOpeningId,
          status: result.status,
        },
        "Main account opening job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeOnboardingFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            mainAccountOpeningId: payload.mainAccountOpeningId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Main account opening job could not be processed",
        );
        if (failure.permanent) {
          throw new PermanentJobError("Main account opening requires review.", {
            cause: error,
          });
        }
      }

      throw error;
    }
  };
}
