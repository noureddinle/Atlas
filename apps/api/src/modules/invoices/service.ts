import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { ResourceChangeSource } from "@atlas/infra";
import type { ApiCrypto } from "../crypto/index.js";
import { createInvoicesDocumentService } from "./documents.js";
import { createInvoiceEncryption } from "./encryption.js";
import { createInvoiceStreamReadService, createInvoicesReadService } from "./reads.js";
import { createInvoiceStreamService } from "./stream.js";
import { createInvoicesWriteService } from "./writes.js";

export interface InvoicesServiceOptions {
  db: DatabaseClient;
  crypto: Pick<ApiCrypto, "fieldEncryptor">;
  changes?: ResourceChangeSource;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
}
export function createInvoicesService({
  db,
  crypto,
  changes,
  enqueuePublication,
}: InvoicesServiceOptions) {
  const encryption = createInvoiceEncryption({
    encryptor: crypto.fieldEncryptor,
  });

  const reads = createInvoicesReadService({ db, encryption });
  const writes = createInvoicesWriteService({ db, encryption });
  const documents = createInvoicesDocumentService({
    db,
    encryption,
    enqueuePublication,
  });

  const streams = createInvoiceStreamService({
    ...createInvoiceStreamReadService({ db }),
    ...(changes ? { changes } : {}),
  });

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
    stream: streams.stream,
  };
}

export type InvoicesService = ReturnType<typeof createInvoicesService>;
