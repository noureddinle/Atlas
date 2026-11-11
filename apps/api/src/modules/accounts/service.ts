import { createAccountsReadService } from "./reads.js";
import type { AccountsServiceOptions } from "./types.js";
import { createAccountsWriteService } from "./writes.js";

export type { AccountsServiceOptions } from "./types.js";

export function createAccountsService({ db, encryptor }: AccountsServiceOptions) {
  const reads = createAccountsReadService({ db });
  const writes = createAccountsWriteService({ db, encryptor });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    setDefault: writes.setDefault,
    disable: writes.disable,
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
