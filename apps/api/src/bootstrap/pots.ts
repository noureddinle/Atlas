import {
  type JobQueue,
  processPotOpeningJob,
  processPotTransferJob,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import {
  createPotsService,
  type PotsServiceOptions,
} from "../modules/pots/index.js";

export interface PotsBootstrapOptions
  extends Pick<PotsServiceOptions, "db"> {
  queue: Pick<JobQueue, "send">;
}

export function createPotTransferProcessing({
  queue,
}: Pick<PotsBootstrapOptions, "queue">): Pick<
  PotsServiceOptions,
  "enqueueProcessing"
> {
  return {
    async enqueueProcessing(trx, target) {
      const id = await queue.send(
        processPotTransferJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          potId: target.pot_id,
          potTransferId: target.pot_transfer_id,
        },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError(
          "service_unavailable",
          "Pot transfer processing is unavailable.",
        );
      }
    },
  };
}

export function createConfiguredPotsService({
  db,
  queue,
}: PotsBootstrapOptions) {
  return createPotsService({
    db,
    ...createPotTransferProcessing({ queue }),

    async enqueueOpening(trx, target) {
      const id = await queue.send(
        processPotOpeningJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          potId: target.pot_id,
        },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError(
          "service_unavailable",
          "Pot opening is unavailable.",
        );
      }
    },
  });
}