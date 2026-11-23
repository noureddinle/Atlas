import type { DatabaseClient } from "@atlas/db";
import type { Cache } from "@atlas/infra";
import { createTaxRatesCache } from "./cache.js";
import { createTaxRatesReadService } from "./reads.js";
import { createTaxRatesWriteService } from "./writes.js";

export interface TaxRatesServiceOptions {
  db: DatabaseClient;
  cache?: Cache;
}

export function createTaxRatesService({
  db,
  cache,
}: TaxRatesServiceOptions) {
  const options = {
    db,
    ...(cache ? { cache: createTaxRatesCache(cache) } : {}),
  };

  const reads = createTaxRatesReadService(options);
  const writes = createTaxRatesWriteService(options);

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