import type { DatabaseClient } from "@software/db";
import { createWalletsReadService } from "./reads.js";

export interface WalletsServiceOptions {
  db: DatabaseClient;
}

export function createWalletsService({ db }: WalletsServiceOptions) {
  const reads = createWalletsReadService({ db });

  return {
    list: reads.list,
    get: reads.get,
    balance: reads.balance,
    limits: reads.limits,
  };
}

export type WalletsService = ReturnType<typeof createWalletsService>;
