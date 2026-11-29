import { createAccountApplicationsReadService } from "./reads.js";
import {
  type AccountApplicationsWriteServiceOptions,
  createAccountApplicationsWriteService,
} from "./writes.js";

export type AccountApplicationsServiceOptions = AccountApplicationsWriteServiceOptions;

export function createAccountApplicationsService(options: AccountApplicationsServiceOptions) {
  const reads = createAccountApplicationsReadService({ db: options.db });
  const writes = createAccountApplicationsWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    submit: writes.submit,
  };
}

export type AccountApplicationsService = ReturnType<typeof createAccountApplicationsService>;
