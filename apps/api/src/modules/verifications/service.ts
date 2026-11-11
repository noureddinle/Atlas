import { createVerificationsReadService } from "./reads.js";
import type { VerificationsServiceOptions } from "./types.js";
import { createVerificationsWriteService } from "./writes.js";

export type { VerificationsServiceOptions } from "./types.js";

export function createVerificationsService({
  db,
  resolveProvider,
  enqueueDispatch,
}: VerificationsServiceOptions) {
  const reads = createVerificationsReadService({ db });
  const writes = createVerificationsWriteService({ db, resolveProvider, enqueueDispatch });

  return {
    start: writes.start,
    list: reads.list,
    get: reads.get,
  };
}

export type VerificationsService = ReturnType<typeof createVerificationsService>;
