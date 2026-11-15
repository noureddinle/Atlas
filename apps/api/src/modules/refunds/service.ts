import type { ResourceChangeSource } from "@software/infra";
import { createRefundDtoMapper } from "./mappers.js";
import { createRefundStreamReadService, createRefundsReadService } from "./reads.js";
import { createRefundStreamService } from "./stream.js";
import { createRefundsWriteService, type RefundsWriteServiceOptions } from "./writes.js";

export interface RefundsServiceOptions extends Omit<RefundsWriteServiceOptions, "toDto"> {
  changes?: ResourceChangeSource;
}

export function createRefundsService(options: RefundsServiceOptions) {
  const { db } = options;
  const toDto = createRefundDtoMapper(db);
  const reads = createRefundsReadService({ db, toDto });
  const writes = createRefundsWriteService({ ...options, toDto });
  const streams = createRefundStreamService({
    ...createRefundStreamReadService({ db, toDto }),
    ...(options.changes ? { changes: options.changes } : {}),
  });

  return {
    request: writes.request,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
    stream: streams.stream,
  };
}

export type RefundsService = ReturnType<typeof createRefundsService>;
