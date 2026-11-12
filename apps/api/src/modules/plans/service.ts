import type { DatabaseClient } from "@software/db";
import { createPlansReadService } from "./reads.js";
import { createPlansWriteService } from "./writes.js";

export interface PlansServiceOptions {
  db: DatabaseClient;
}

export function createPlansService({ db }: PlansServiceOptions) {
  const reads = createPlansReadService({ db });
  const writes = createPlansWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    changeStatus: writes.changeStatus,
  };
}

export type PlansService = ReturnType<typeof createPlansService>;