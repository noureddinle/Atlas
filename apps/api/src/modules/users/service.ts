import type { DatabaseClient } from "@software/db";
import { createUsersReadService } from "./reads.js";
import { createUsersWriteService } from "./writes.js";

export interface UsersServiceOptions {
  db: DatabaseClient;
}

export function createUsersService({ db }: UsersServiceOptions) {
  const reads = createUsersReadService({ db });
  const writes = createUsersWriteService({ db });

  return {
    current: reads.current,
    updateProfile: writes.updateProfile,
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
