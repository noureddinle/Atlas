import type { DatabaseClient, DatabaseTransaction, PayoutScope, PayoutTarget } from "@atlas/db";
import type { ResourceChangeSource } from "@atlas/infra";
import type { ChatReadService } from "../chat/index.js";
import { createPayoutStreamReadService, createPayoutsReadService } from "./reads.js";
import { createPayoutStreamService } from "./stream.js";
import { createPayoutsWriteService } from "./writes.js";

export interface PayoutsServiceOptions {
  db: DatabaseClient;
  changes?: ResourceChangeSource;
  quoteFee(
    trx: DatabaseTransaction,
    input: PayoutScope & {
      source_account_id: string;
      recipient_id: string;
      amount_minor: bigint;
      currency: "MAD";
    },
  ): Promise<bigint>;
  enqueueProcessing(trx: DatabaseTransaction, target: PayoutTarget): Promise<void>;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
  getRunAction?: ChatReadService["getRunAction"];
}

export function createPayoutsService(options: PayoutsServiceOptions) {
  const { db, quoteFee } = options;
  if (typeof quoteFee !== "function") throw new Error("A payout fee policy must be configured.");
  const reads = createPayoutsReadService({ db });
  const writes = createPayoutsWriteService(options);
  const streamReads = createPayoutStreamReadService({ db });
  const streams = createPayoutStreamService({
    ...streamReads,
    ...(options.changes ? { changes: options.changes } : {}),
  });

  return {
    quote: writes.quote,
    request: writes.request,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
    stream: streams.stream,
  };
}

export type PayoutsService = ReturnType<typeof createPayoutsService>;
