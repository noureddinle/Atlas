import type {
  DatabaseClient,
  DatabaseTransaction,
  PaymentTarget,
} from "@software/db";
import type { ResourceChangeSource } from "@software/infra";
import {
  createPaymentEventsReadService,
  createPaymentStreamReadService,
  createPaymentsReadService,
} from "./reads.js";
import { createPaymentStreamService } from "./stream.js";
import { createPaymentsWriteService } from "./writes.js";

export interface PaymentsServiceOptions {
  db: DatabaseClient;

  /** Internal wakeups for payment snapshots. */
  changes?: ResourceChangeSource;

  /** Persist the processing job using the supplied transaction. */
  enqueueProcessing(
    trx: DatabaseTransaction,
    target: PaymentTarget,
  ): Promise<void>;
}

export function createPaymentsService({
  db,
  enqueueProcessing,
  changes,
}: PaymentsServiceOptions) {
  const reads = createPaymentsReadService({ db });
  const eventReads = createPaymentEventsReadService({ db });
  const streamReads = createPaymentStreamReadService({ db });
  const writes = createPaymentsWriteService({ db, enqueueProcessing });

  const streams = createPaymentStreamService({
    ...streamReads,
    ...(changes ? { changes } : {}),
  });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    events: eventReads.events,
    stream: streams.stream,
  };
}

export type PaymentsService = ReturnType<
  typeof createPaymentsService
>;