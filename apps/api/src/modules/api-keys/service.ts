import type { DatabaseClient } from "@software/db";
import type { ApiCrypto } from "../crypto/index.js";
import { createApiKeysReadService } from "./reads.js";
import { createApiKeysWriteService } from "./writes.js";

export interface ApiKeysServiceOptions {
  db: DatabaseClient;
  crypto: ApiCrypto;
}

export function createApiKeysService({ db, crypto }: ApiKeysServiceOptions) {
  const reads = createApiKeysReadService({ db });
  const writes = createApiKeysWriteService({ db, crypto });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    rename: writes.rename,
    revoke: writes.revoke,
    rotate: writes.rotate,
  };
}

export type ApiKeysService = ReturnType<typeof createApiKeysService>;
