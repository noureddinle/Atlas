import type { DatabaseClient } from "@software/db";
import { createMembershipsReadService } from "./reads.js";
import { createMembershipsWriteService } from "./writes.js";

export interface MembershipsServiceOptions {
  db: DatabaseClient;
}

export function createMembershipsService({ db }: MembershipsServiceOptions) {
  const reads = createMembershipsReadService({ db });
  const writes = createMembershipsWriteService({ db });

  return {
    list: reads.list,
    get: reads.get,
    add: writes.add,
    changeRole: writes.changeRole,
    remove: writes.remove,
  };
}

export type MembershipsService = ReturnType<typeof createMembershipsService>;
