import type { DatabaseClient } from "@software/db";
import { createRefundDtoMapper } from "./mappers.js";
import { createRefundsReadService } from "./reads.js";
import { createRefundsWriteService } from "./writes.js";

export interface RefundsServiceOptions {
  db: DatabaseClient;
}

export function createRefundsService({ db }: RefundsServiceOptions) {
  const toDto = createRefundDtoMapper(db);
  const reads = createRefundsReadService({ db, toDto });
  const writes = createRefundsWriteService({ db, toDto });

  return {
    request: writes.request,
    list: reads.list,
    get: reads.get,
    cancel: writes.cancel,
  };
}

export type RefundsService = ReturnType<typeof createRefundsService>;
