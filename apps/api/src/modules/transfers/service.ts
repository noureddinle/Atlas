import { createTransfersReadService } from "./reads.js";
import { createTransfersWriteService, type TransfersWriteServiceOptions } from "./writes.js";

export type TransfersServiceOptions = TransfersWriteServiceOptions;

export function createTransfersService(options: TransfersServiceOptions) {
  const reads = createTransfersReadService({ db: options.db });
  const writes = createTransfersWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
  };
}

export type TransfersService = ReturnType<typeof createTransfersService>;
