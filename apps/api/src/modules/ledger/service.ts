import type { DatabaseClient } from "@software/db";
import { createLedgerReadService } from "./reads.js";

export interface LedgerServiceOptions {
  db: DatabaseClient;
}

export function createLedgerService({ db }: LedgerServiceOptions) {
  const reads = createLedgerReadService({ db });

  return {
    list: reads.list,
    get: reads.get,
    walletEntries: reads.walletEntries,
  };
}

export type LedgerService = ReturnType<typeof createLedgerService>;
