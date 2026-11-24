import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { ResourceChangeSource } from "@atlas/infra";
import {
  createSubscriptionInvoiceReadService,
  createSubscriptionStreamReadService,
  createSubscriptionsReadService,
  type SubscriptionInvoiceReadServiceOptions,
} from "./reads.js";
import { createSubscriptionStreamService } from "./stream.js";
import { createSubscriptionsWriteService } from "./writes.js";

export interface SubscriptionsServiceOptions {
  db: DatabaseClient;
  listInvoices: SubscriptionInvoiceReadServiceOptions["listInvoices"];
  changes?: ResourceChangeSource;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
}

export function createSubscriptionsService({
  db,
  changes,
  listInvoices,
  enqueuePublication,
}: SubscriptionsServiceOptions) {
  const reads = createSubscriptionsReadService({ db });
  const invoiceReads = createSubscriptionInvoiceReadService({ db, listInvoices });
  const writes = createSubscriptionsWriteService({ db, enqueuePublication });

  const streams = createSubscriptionStreamService({
    ...createSubscriptionStreamReadService({ db }),
    ...(changes ? { changes } : {}),
  });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    invoices: invoiceReads.invoices,
    update: writes.update,
    cancel: writes.cancel,
    setCancellation: writes.setCancellation,
    stream: streams.stream,
  };
}

export type SubscriptionsService = ReturnType<typeof createSubscriptionsService>;
