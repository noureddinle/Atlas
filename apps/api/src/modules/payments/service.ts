import type { DatabaseClient, DatabaseTransaction, PaymentTarget } from "@software/db";
import { createPaymentEventsReadService, createPaymentsReadService } from "./reads.js";
import { createPaymentsWriteService } from "./writes.js";

export interface PaymentsServiceOptions {
  db: DatabaseClient;

  /** Persist the processing job using the supplied transaction. */
  enqueueProcessing(trx: DatabaseTransaction, target: PaymentTarget): Promise<void>;
}

export function createPaymentsService({ db, enqueueProcessing }: PaymentsServiceOptions) {
  const reads = createPaymentsReadService({ db });
  const eventReads = createPaymentEventsReadService({ db });
  const writes = createPaymentsWriteService({ db, enqueueProcessing });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    events: eventReads.events,
  };
}

export type PaymentsService = ReturnType<typeof createPaymentsService>;
