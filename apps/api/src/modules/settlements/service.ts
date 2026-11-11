import type { DatabaseClient } from "@software/db";
import { createSettlementsReadService } from "./reads.js";

export interface SettlementsServiceOptions {
  db: DatabaseClient;
}

export function createSettlementsService({ db }: SettlementsServiceOptions) {
  const reads = createSettlementsReadService({ db });

  return {
    list: reads.list,
    get: reads.get,
    lines: reads.lines,
  };
}

export type SettlementsService = ReturnType<typeof createSettlementsService>;
