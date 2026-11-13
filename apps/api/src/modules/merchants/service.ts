import type { DatabaseClient } from "@software/db";
import { createMerchantsReadService } from "./reads.js";
import { createMerchantsWriteService } from "./writes.js";

export interface MerchantsServiceOptions {
  db: DatabaseClient;
}

export function createMerchantsService({ db }: MerchantsServiceOptions) {
  const reads = createMerchantsReadService({ db });
  const writes = createMerchantsWriteService({ db });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    updateProfile: writes.updateProfile,
    updateDraft: writes.updateDraft,
    getTaxSettings: reads.getTaxSettings,
    updateTaxSettings: writes.updateTaxSettings,
  };
}

export type MerchantsService = ReturnType<typeof createMerchantsService>;
