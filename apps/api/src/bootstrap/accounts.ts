import type { DatabaseClient } from "@atlas/db";
import {
  type JobQueue,
  processPotClosureJob,
  processPotOpeningJob,
  processPotTransferJob,
} from "@atlas/infra";
import { createAccountsService } from "../modules/accounts/index.js";
import {
  createTransfersService,
  type EnqueueTransferProcessing,
  type TransfersServiceOptions,
} from "../modules/transfers/index.js";
import { sendInTransaction } from "./jobs.js";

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
      await sendInTransaction(
        queue,
        trx,
        processPotTransferJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          potId: target.pot_id,
          potTransferId: target.pot_transfer_id,
        },
        "Transfer processing is unavailable.",
      );
    },
  };
}

export function createConfiguredTransfersService({
  queue,
  ...options
}: AccountsBootstrapOptions & Pick<TransfersServiceOptions, "getRunAction">) {
  return createTransfersService({
    ...options,
    ...createTransferProcessing({ queue }),
  });
}

export function createConfiguredAccountsService({ db, queue }: AccountsBootstrapOptions) {
  return createAccountsService({
    db,

    async enqueueOpening(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processPotOpeningJob,
        { version: 1, merchantId: target.merchant_id, potId: target.pot_id },
        "Pot account opening is unavailable.",
      );
    },

    async enqueueClosure(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processPotClosureJob,
        { version: 1, merchantId: target.merchant_id, potId: target.pot_id },
        "Pot account closure is unavailable.",
      );
    },
  });
}
