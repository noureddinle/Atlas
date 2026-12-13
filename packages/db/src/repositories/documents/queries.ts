import { DOCUMENT_EMBEDDING_DIMENSIONS } from "@atlas/contract";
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

function selectReadyDocumentChunks(db: DatabaseClient, merchantId: string) {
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
    ])
    .where("chunk.merchant_id", "=", merchantId)
    .where("document_index.status", "=", "ready")
    .where("file.status", "=", "ready")
    .where("file.purpose", "=", "document");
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

  return selectReadyDocumentChunks(db, scope.merchant_id)
    .select(score.as("score"))
    .where(sql<boolean>`chunk.search_vector @@ ${query}`)
    .orderBy("score", "desc")
    .orderBy("chunk.file_id")
    .orderBy("chunk.page_number")
    .orderBy("chunk.start_offset")
    .limit(pageLimit(input.limit ?? 8, "Document chunk search"))
    .execute();
}

export function searchDocumentChunksByEmbedding(
  db: DatabaseClient,
  input: StorageFileScope & { model: string; embedding: readonly number[]; limit?: number },
) {
  const scope = normalizeStorageFileScope(input);
  if (input.embedding.length !== DOCUMENT_EMBEDDING_DIMENSIONS) {
    throw new RangeError(`Expected a ${DOCUMENT_EMBEDDING_DIMENSIONS}-dimensional embedding`);
  }

  const vector = Array.from(input.embedding, Math.fround);
  if (vector.some((value) => !Number.isFinite(value)) || !vector.some((value) => value !== 0)) {
    throw new RangeError("Document search requires a finite, nonzero embedding");
  }

  const distance = sql<number>`
    chunk.embedding OPERATOR(public.<=>) ${JSON.stringify(vector)}::public.vector(1024)
  `;

  return selectReadyDocumentChunks(db, scope.merchant_id)
    .select(distance.as("distance"))
    .where("chunk.embedding_model", "=", input.model)
    .where("chunk.embedding", "is not", null)
    .orderBy("distance", "asc")
    .orderBy("chunk.file_id")
    .orderBy("chunk.page_number")
    .orderBy("chunk.start_offset")
    .limit(pageLimit(input.limit ?? 8, "Document chunk search"))
    .execute();
}
