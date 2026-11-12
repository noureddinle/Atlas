import type { DatabaseClient } from "@software/db";
import type { Cache } from "@software/infra";
import { createProductsCache } from "./cache.js";
import { createProductsReadService } from "./reads.js";
import { createProductsWriteService } from "./writes.js";

export interface ProductsServiceOptions {
  db: DatabaseClient;
  cache?: Cache;
}

export function createProductsService({ db, cache }: ProductsServiceOptions) {
  const options = { db, ...(cache ? { cache: createProductsCache(cache) } : {}) };
  const reads = createProductsReadService(options);
  const writes = createProductsWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type ProductsService = ReturnType<typeof createProductsService>;
