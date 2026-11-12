import type { DatabaseClient } from "@software/db";
import { createSubscriptionsReadService } from "./reads.js";
import { createSubscriptionsWriteService } from "./writes.js";

export interface SubscriptionsServiceOptions {
  db: DatabaseClient;
}

export function createSubscriptionsService({
  db,
}: SubscriptionsServiceOptions) {
  const reads = createSubscriptionsReadService({ db });
  const writes = createSubscriptionsWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    cancel: writes.cancel,
    setCancellation: writes.setCancellation,
  };
}

export type SubscriptionsService = ReturnType<
  typeof createSubscriptionsService
>;