import type {
  ProcessAccountApplicationPayload,
  ProcessBusinessAccountOpeningPayload,
} from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  PermanentJobError,
  processBusinessAccountOpeningJob,
  publishOutboxJob,
} from "@atlas/infra";
import type { AccountApplicationsProcessor } from "./applications.js";
import { describeOnboardingFailure } from "./errors.js";
import type { BusinessAccountOpeningsProcessor } from "./openings.js";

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
        const id = await queue.send(publishOutboxJob, { version: 1 });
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

export interface BusinessAccountOpeningsHandlerOptions {
  processor: BusinessAccountOpeningsProcessor;
  queue: Pick<JobQueue, "send">;
}

export function createBusinessAccountOpeningsHandler({
  processor,
  queue,
}: BusinessAccountOpeningsHandlerOptions): JobHandler<ProcessBusinessAccountOpeningPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.status === "pending") {
        await queue.send(processBusinessAccountOpeningJob, payload, {
          singletonKey: payload.businessAccountId.toLowerCase(),
          singletonSeconds: 60,
          singletonNextSlot: true,
          startAfter: 30,
        });
      }

      context.logger.info(
        {
          merchantId: payload.merchantId,
          businessAccountId: result.businessAccountId,
          status: result.status,
        },
        "Business account opening job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeOnboardingFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            businessAccountId: payload.businessAccountId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Business account opening job could not be processed",
        );
        if (failure.permanent) {
          throw new PermanentJobError("Business account opening requires review.", {
            cause: error,
          });
        }
      }

      throw error;
    }
  };
}
