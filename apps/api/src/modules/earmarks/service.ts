import {
  createEarmarkConversionsService,
  type EarmarkConversionsServiceOptions,
} from "./conversions.js";
import { createEarmarksReadService } from "./reads.js";
import {
  createEarmarksWriteService,
  type EarmarksWriteServiceOptions,
} from "./writes.js";

export interface EarmarksServiceOptions
  extends EarmarksWriteServiceOptions, EarmarkConversionsServiceOptions {}

export function createEarmarksService(options: EarmarksServiceOptions) {
  const reads = createEarmarksReadService({ db: options.db });
  const writes = createEarmarksWriteService({ db: options.db });
  const conversions = createEarmarkConversionsService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    archive: writes.archive,
    convertToPot: conversions.convertToPot,
  };
}

export type EarmarksService = ReturnType<typeof createEarmarksService>;