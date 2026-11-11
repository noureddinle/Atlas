import type { DatabaseClient } from "@software/db";
import { createSessionsReadService } from "./reads.js";
import { createSessionsWriteService } from "./writes.js";

export interface SessionsServiceOptions {
  db: DatabaseClient;
}

export function createSessionsService({ db }: SessionsServiceOptions) {
  const reads = createSessionsReadService({ db });
  const writes = createSessionsWriteService({ db });

  return {
    list: reads.list,
    revoke: writes.revoke,
  };
}

export type SessionsService = ReturnType<typeof createSessionsService>;
