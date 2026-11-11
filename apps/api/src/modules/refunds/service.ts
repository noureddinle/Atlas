import { createRefundDtoMapper } from "./mappers.js";
import { createRefundsReadService } from "./reads.js";
import { createRefundsWriteService, type RefundsWriteServiceOptions } from "./writes.js";

export type RefundsServiceOptions = Omit<RefundsWriteServiceOptions, "toDto">;

export function createRefundsService(options: RefundsServiceOptions) {
  const { db } = options;
  const toDto = createRefundDtoMapper(db);
  const reads = createRefundsReadService({ db, toDto });
  const writes = createRefundsWriteService({ ...options, toDto });

  return {
    request: writes.request,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
  };
}

export type RefundsService = ReturnType<typeof createRefundsService>;
