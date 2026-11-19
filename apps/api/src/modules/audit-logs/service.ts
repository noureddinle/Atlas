import type { DatabaseClient } from "@atlas/db";
import { createAuditLogsReadService } from "./reads.js";

export interface AuditLogsServiceOptions {
  db: DatabaseClient;
}

export function createAuditLogsService({ db }: AuditLogsServiceOptions) {
  const reads = createAuditLogsReadService({ db });

  return {
    list: reads.list,
  };
}

export type AuditLogsService = ReturnType<typeof createAuditLogsService>;
