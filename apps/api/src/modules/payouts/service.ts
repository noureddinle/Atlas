import type { DatabaseClient, DatabaseTransaction, PayoutScope, PayoutTarget } from "@software/db";
import { createPayoutsReadService } from "./reads.js";
import { createPayoutsWriteService } from "./writes.js";

export interface PayoutsServiceOptions {
  db: DatabaseClient;
  quoteFee(
    trx: DatabaseTransaction,
    input: PayoutScope & {
      wallet_id: string;
      bank_account_id: string;
      amount_minor: bigint;
      currency: "MAD";
    },
  ): Promise<bigint>;
  enqueueProcessing(trx: DatabaseTransaction, target: PayoutTarget): Promise<void>;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
}

export function createPayoutsService(options: PayoutsServiceOptions) {
  const { db, quoteFee } = options;
  if (typeof quoteFee !== "function") throw new Error("A payout fee policy must be configured.");
  const reads = createPayoutsReadService({ db });
  const writes = createPayoutsWriteService(options);

  return {
    quote: writes.quote,
    request: writes.request,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
  };
}

export type PayoutsService = ReturnType<typeof createPayoutsService>;
