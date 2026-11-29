import type {
  ProcessPotClosurePayload,
  ProcessPotOpeningPayload,
  ProcessPotTransferPayload,
} from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  PermanentJobError,
  processPotClosureJob,
  processPotOpeningJob,
  processPotTransferJob,
} from "@atlas/infra";
import type { PotClosuresProcessor } from "./closure.js";
import {
  describePotClosureFailure,
  describePotOpeningFailure,
  describePotTransferFailure,
} from "./errors.js";
import type { PotOpeningsProcessor } from "./opening.js";
import type { PotTransfersProcessor } from "./transfers.js";

export interface PotOpeningsHandlerOptions {
  processor: PotOpeningsProcessor;
  queue: Pick<JobQueue, "send">;
}

export interface PotTransfersHandlerOptions {
  processor: PotTransfersProcessor;
  queue: Pick<JobQueue, "send">;
}

export function createPotOpeningsHandler({
  processor,
  queue,
}: PotOpeningsHandlerOptions): JobHandler<ProcessPotOpeningPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.status === "pending") {
        await queue.send(processPotOpeningJob, payload, {
          singletonKey: payload.potId.toLowerCase(),
          singletonSeconds: 60,
          singletonNextSlot: true,
          startAfter: 30,
        });
      }

      context.signal.throwIfAborted();

      context.logger.info(
        {
          merchantId: payload.merchantId,
          potId: result.potId,
          status: result.status,
        },
        "Pot opening job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();

      const failure = describePotOpeningFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            potId: payload.potId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Pot opening job could not be processed",
        );

        if (failure.permanent) {
          throw new PermanentJobError("Pot opening requires review.", { cause: error });
        }
      }

      throw error;
    }
  };
}

export function createPotTransfersHandler({
  processor,
  queue,
}: PotTransfersHandlerOptions): JobHandler<ProcessPotTransferPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.status === "pending") {
        await queue.send(processPotTransferJob, payload, {
          singletonKey: payload.potTransferId.toLowerCase(),
          singletonSeconds: 60,
          singletonNextSlot: true,
          startAfter: 30,
        });
      }

      context.signal.throwIfAborted();

      context.logger.info(
        {
          merchantId: payload.merchantId,
          potId: payload.potId,
          potTransferId: result.potTransferId,
          status: result.status,
        },
        "Pot transfer job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();

      const failure = describePotTransferFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            potId: payload.potId,
            potTransferId: payload.potTransferId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Pot transfer job could not be processed",
        );

        if (failure.permanent) {
          throw new PermanentJobError("Pot transfer requires review.", { cause: error });
        }
      }

      throw error;
    }
  };
}
export interface PotClosuresHandlerOptions {
  processor: PotClosuresProcessor;
  queue: Pick<JobQueue, "send">;
}

export function createPotClosuresHandler({
  processor,
  queue,
}: PotClosuresHandlerOptions): JobHandler<ProcessPotClosurePayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    try {
      const result = await processor.process(payload, context.signal);
      context.signal.throwIfAborted();

      if (result.status === "pending") {
        await queue.send(processPotClosureJob, payload, {
          singletonKey: `${payload.potId.toLowerCase()}:closure`,
          singletonSeconds: 60,
          singletonNextSlot: true,
          startAfter: 30,
        });
      }

      context.logger.info(
        { merchantId: payload.merchantId, potId: result.potId, status: result.status },
        "Pot closure job processed",
      );
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describePotClosureFailure(error);

      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            potId: payload.potId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Pot closure job could not be processed",
        );

        if (failure.permanent) {
          throw new PermanentJobError("Pot closure requires review.", { cause: error });
        }
      }

      throw error;
    }
  };
}
