import { type NotNull, sql } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import { pageLimit } from "../shared/validation.js";
import type { StorageFileScope, StorageFileTarget } from "../storage/types.js";
import { normalizeStorageFileScope, normalizeStorageFileTarget } from "../storage/validation.js";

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

export function searchDocumentChunks(
  db: DatabaseClient,
  input: StorageFileScope & { query: string; limit?: number },
) {
  const scope = normalizeStorageFileScope(input);
  const text = input.query.trim();
  if (text.length === 0 || Array.from(text).length > 1_200 || text.includes("\0")) {
    throw new RangeError("Document search requires 1 to 1200 characters without null bytes");
  }

  const query = sql`plainto_tsquery('pg_catalog.simple'::regconfig, ${text})`;
  const score = sql<number>`ts_rank_cd(chunk.search_vector, ${query})`;

  return db
    .selectFrom("document_chunks as chunk")
    .innerJoin("document_indexes as document_index", (join) =>
      join
        .onRef("document_index.merchant_id", "=", "chunk.merchant_id")
        .onRef("document_index.file_id", "=", "chunk.file_id"),
    )
    .innerJoin("storage_files as file", (join) =>
      join
        .onRef("file.merchant_id", "=", "chunk.merchant_id")
        .onRef("file.id", "=", "chunk.file_id"),
    )
    .select([
      "chunk.file_id",
      "file.filename",
      "chunk.page_number",
      "chunk.start_offset",
      "chunk.end_offset",
      "chunk.content",
      score.as("score"),
    ])
    .where("chunk.merchant_id", "=", scope.merchant_id)
    .where("document_index.status", "=", "ready")
    .where("file.status", "=", "ready")
    .where("file.purpose", "=", "document")
    .where(sql<boolean>`chunk.search_vector @@ ${query}`)
    .orderBy("score", "desc")
    .orderBy("chunk.file_id")
    .orderBy("chunk.page_number")
    .orderBy("chunk.start_offset")
    .limit(pageLimit(input.limit ?? 8, "Document chunk search"))
    .execute();
}
