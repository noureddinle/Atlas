import type { DatabaseClient } from "@software/db";
import { createPricesReadService } from "./reads.js";
import { createPricesWriteService } from "./writes.js";

export interface PricesServiceOptions {
  db: DatabaseClient;
}

export function createPricesService({ db }: PricesServiceOptions) {
  const reads = createPricesReadService({ db });
  const writes = createPricesWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type PricesService = ReturnType<typeof createPricesService>;