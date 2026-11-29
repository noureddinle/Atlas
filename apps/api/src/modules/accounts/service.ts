import { createAccountsReadService } from "./reads.js";
import { type AccountsWriteServiceOptions, createAccountsWriteService } from "./writes.js";

export type AccountsServiceOptions = AccountsWriteServiceOptions;

export function createAccountsService(options: AccountsServiceOptions) {
  const reads = createAccountsReadService({ db: options.db });
  const writes = createAccountsWriteService(options);

  return {
    list: reads.list,
    get: reads.get,
    balance: reads.balance,
    createPot: writes.createPotAccount,
    updatePot: writes.updatePotAccount,
    closePot: writes.closePotAccount,
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
