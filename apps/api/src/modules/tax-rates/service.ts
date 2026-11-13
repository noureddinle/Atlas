import type { DatabaseClient } from "@software/db";
import { createTaxRatesReadService } from "./reads.js";
import { createTaxRatesWriteService } from "./writes.js";

export interface TaxRatesServiceOptions {
  db: DatabaseClient;
}

export function createTaxRatesService({
  db,
}: TaxRatesServiceOptions) {
  const reads = createTaxRatesReadService({ db });
  const writes = createTaxRatesWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
  };
}

export type TaxRatesService = ReturnType<
  typeof createTaxRatesService
>;