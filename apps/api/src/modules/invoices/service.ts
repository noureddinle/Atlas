import type { DatabaseClient } from "@software/db";
import type { ApiCrypto } from "../crypto/index.js";
import { createInvoicesDocumentService } from "./documents.js";
import { createInvoiceEncryption } from "./encryption.js";
import { createInvoicesReadService } from "./reads.js";
import { createInvoicesWriteService } from "./writes.js";

export interface InvoicesServiceOptions {
  db: DatabaseClient;
  crypto: Pick<ApiCrypto, "fieldEncryptor">;
}

export function createInvoicesService({ db, crypto }: InvoicesServiceOptions) {
  const encryption = createInvoiceEncryption({
    encryptor: crypto.fieldEncryptor,
  });

  const reads = createInvoicesReadService({ db, encryption });
  const writes = createInvoicesWriteService({ db, encryption });
  const documents = createInvoicesDocumentService({ db, encryption });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    updateMetadata: writes.updateMetadata,
    items: reads.items,
    replaceItems: writes.replaceItems,
    finalize: documents.finalize,
    void: documents.void,
    markUncollectible: documents.markUncollectible,
    balance: reads.balance,
    payments: reads.payments,
  };
}

export type InvoicesService = ReturnType<typeof createInvoicesService>;
