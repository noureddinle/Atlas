import type { DatabaseClient } from "@atlas/db";
import {
  type JobQueue,
  processPotClosureJob,
  processPotOpeningJob,
  processPotTransferJob,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { createAccountsService } from "../modules/accounts/index.js";
import {
  createTransfersService,
  type EnqueueTransferProcessing,
} from "../modules/transfers/index.js";

interface AccountsBootstrapOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

/** Transactional wakeup for transfer processing, shared with earmark conversion. */
export function createTransferProcessing({ queue }: Pick<AccountsBootstrapOptions, "queue">): {
  enqueueProcessing: EnqueueTransferProcessing;
} {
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
        throw new AppError("service_unavailable", "Transfer processing is unavailable.");
      }
    },
  };
}

export function createConfiguredTransfersService({ db, queue }: AccountsBootstrapOptions) {
  return createTransfersService({ db, ...createTransferProcessing({ queue }) });
}

export function createConfiguredAccountsService({ db, queue }: AccountsBootstrapOptions) {
  return createAccountsService({
    db,

    async enqueueOpening(trx, target) {
      const id = await queue.send(
        processPotOpeningJob,
        { version: 1, merchantId: target.merchant_id, potId: target.pot_id },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError("service_unavailable", "Pot account opening is unavailable.");
      }
    },

    async enqueueClosure(trx, target) {
      const id = await queue.send(
        processPotClosureJob,
        { version: 1, merchantId: target.merchant_id, potId: target.pot_id },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError("service_unavailable", "Pot account closure is unavailable.");
      }
    },
  });
}
