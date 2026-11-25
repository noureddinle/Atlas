import type { DatabaseClient } from "@atlas/db";
import { createEarmarksReadService } from "./reads.js";
import { createEarmarksWriteService } from "./writes.js";

export interface EarmarksServiceOptions {
  db: DatabaseClient;
}

export function createEarmarksService({ db }: EarmarksServiceOptions) {
  const reads = createEarmarksReadService({ db });
  const writes = createEarmarksWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    archive: writes.archive,
  };
}

export type EarmarksService = ReturnType<typeof createEarmarksService>;