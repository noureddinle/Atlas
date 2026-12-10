import type { NotNull } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import type { StorageFileTarget } from "../storage/types.js";
import { normalizeStorageFileTarget } from "../storage/validation.js";

export function findQueuedDocumentIndexFile(db: DatabaseClient, input: StorageFileTarget) {
  const target = normalizeStorageFileTarget(input);

  return db
    .selectFrom("document_indexes as document_index")
    .innerJoin("storage_files as file", (join) =>
      join
        .onRef("file.id", "=", "document_index.file_id")
        .onRef("file.merchant_id", "=", "document_index.merchant_id"),
    )
    .select(["file.object_key", "file.size_bytes", "file.etag"])
    .where("document_index.merchant_id", "=", target.merchant_id)
    .where("document_index.file_id", "=", target.file_id)
    .where("document_index.status", "=", "queued")
    .where("file.purpose", "=", "document")
    .where("file.status", "=", "ready")
    .where("file.etag", "is not", null)
    .$narrowType<{ etag: NotNull }>()
    .executeTakeFirst();
}