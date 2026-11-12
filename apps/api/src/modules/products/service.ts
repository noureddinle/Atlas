import type { DatabaseClient } from "@software/db";
import { createProductsReadService } from "./reads.js";
import { createProductsWriteService } from "./writes.js";

export interface ProductsServiceOptions {
  db: DatabaseClient;
}

export function createProductsService({
  db,
}: ProductsServiceOptions) {
  const reads = createProductsReadService({ db });
  const writes = createProductsWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type ProductsService = ReturnType<
  typeof createProductsService
>;