import type { DatabaseClient } from "@software/db";
import { createCheckoutOriginsReadService } from "./reads.js";
import { createCheckoutOriginsWriteService } from "./writes.js";

export interface CheckoutOriginsServiceOptions {
  db: DatabaseClient;
}

export function createCheckoutOriginsService({ db }: CheckoutOriginsServiceOptions) {
  const reads = createCheckoutOriginsReadService({ db });
  const writes = createCheckoutOriginsWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
  };
}

export type CheckoutOriginsService = ReturnType<typeof createCheckoutOriginsService>;
