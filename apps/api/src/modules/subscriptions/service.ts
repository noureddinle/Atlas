import type { DatabaseClient } from "@software/db";
import type { ResourceChangeSource } from "@software/infra";
import { createSubscriptionStreamReadService, createSubscriptionsReadService } from "./reads.js";
import { createSubscriptionStreamService } from "./stream.js";
import { createSubscriptionsWriteService } from "./writes.js";

export interface SubscriptionsServiceOptions {
  db: DatabaseClient;
  changes?: ResourceChangeSource;
}

export function createSubscriptionsService({ db, changes }: SubscriptionsServiceOptions) {
  const reads = createSubscriptionsReadService({ db });
  const writes = createSubscriptionsWriteService({ db });

  const streams = createSubscriptionStreamService({
    ...createSubscriptionStreamReadService({ db }),
    ...(changes ? { changes } : {}),
  });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    cancel: writes.cancel,
    setCancellation: writes.setCancellation,
    stream: streams.stream,
  };
}

export type SubscriptionsService = ReturnType<typeof createSubscriptionsService>;
