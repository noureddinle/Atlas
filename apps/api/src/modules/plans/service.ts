import type { DatabaseClient } from "@software/db";
import type { Cache } from "@software/infra";
import { createPlansCache } from "./cache.js";
import { createPlansReadService } from "./reads.js";
import { createPlansWriteService } from "./writes.js";

export interface PlansServiceOptions {
  db: DatabaseClient;
  cache?: Cache;
}

export function createPlansService({ db, cache }: PlansServiceOptions) {
  const options = { db, ...(cache ? { cache: createPlansCache(cache) } : {}) };
  const reads = createPlansReadService(options);
  const writes = createPlansWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type PlansService = ReturnType<typeof createPlansService>;
