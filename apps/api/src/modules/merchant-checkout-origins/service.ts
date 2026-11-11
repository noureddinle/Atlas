import type { DatabaseClient } from "@software/db";
import { createMerchantCheckoutOriginsReadService } from "./reads.js";
import { createMerchantCheckoutOriginsWriteService } from "./writes.js";

export interface MerchantCheckoutOriginsServiceOptions {
  db: DatabaseClient;
}

export function createMerchantCheckoutOriginsService({
  db,
}: MerchantCheckoutOriginsServiceOptions) {
  const reads = createMerchantCheckoutOriginsReadService({ db });
  const writes = createMerchantCheckoutOriginsWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
  };
}

export type MerchantCheckoutOriginsService = ReturnType<
  typeof createMerchantCheckoutOriginsService
>;