import type { DatabaseClient } from "@software/db";
import type { Cache } from "@software/infra";
import { createPricesCache } from "./cache.js";
import { createPricesReadService } from "./reads.js";
import { createPricesWriteService } from "./writes.js";

export interface PricesServiceOptions {
  db: DatabaseClient;
  cache?: Cache;
}

export function createPricesService({ db, cache }: PricesServiceOptions) {
  const options = { db, ...(cache ? { cache: createPricesCache(cache) } : {}) };
  const reads = createPricesReadService(options);
  const writes = createPricesWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type PricesService = ReturnType<typeof createPricesService>;
