import { createPotsReadService } from "./reads.js";
import {
  createPotsWriteService,
  createPotTransfersWriteService,
  type PotsWriteServiceOptions,
  type PotTransfersWriteServiceOptions,
} from "./writes/index.js";

export interface PotsServiceOptions
  extends PotsWriteServiceOptions, PotTransfersWriteServiceOptions {}

export function createPotsService(options: PotsServiceOptions) {
  const reads = createPotsReadService({ db: options.db });
  const writes = createPotsWriteService(options);
  const transfers = createPotTransfersWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    balance: reads.balance,
    update: writes.update,
    close: writes.close,
    createTransfer: transfers.createTransfer,
    listTransfers: reads.listTransfers,
    getTransfer: reads.getTransfer,
    cancelTransfer: transfers.cancelTransfer,
  };
}

export type PotsService = ReturnType<typeof createPotsService>;