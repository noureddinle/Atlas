import type { DatabaseClient } from "@software/db";
import type { ApiCrypto } from "../crypto/index.js";
import { createCustomerEncryption } from "./encryption.js";
import { createCustomersReadService } from "./reads.js";
import { createCustomersWriteService } from "./writes.js";

export interface CustomersServiceOptions {
  db: DatabaseClient;
  crypto: Pick<ApiCrypto, "fieldEncryptor" | "blindIndexer">;
}

export function createCustomersService({
  db,
  crypto,
}: CustomersServiceOptions) {
  const encryption = createCustomerEncryption({
    encryptor: crypto.fieldEncryptor,
    indexer: crypto.blindIndexer,
  });

  const reads = createCustomersReadService({ db, encryption });
  const writes = createCustomersWriteService({ db, encryption });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    anonymize: writes.anonymize,
    payments: reads.payments,
  };
}

export type CustomersService = ReturnType<typeof createCustomersService>;