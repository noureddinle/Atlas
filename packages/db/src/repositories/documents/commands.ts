import { documentContract } from "@atlas/contract";
import { sql } from "kysely";
import type { DatabaseTransaction } from "../../client/types.js";
import type { StorageFileTarget } from "../storage/types.js";
import { normalizeStorageFileTarget } from "../storage/validation.js";

const { request, response } = documentContract.readPdfIndexChunks;
const PdfIndexChunksSchema = response[200];

export async function queueDocumentIndex(
  trx: DatabaseTransaction,
  input: StorageFileTarget,
): Promise<boolean> {
  const target = normalizeStorageFileTarget(input);

  const eligibleFile = trx
    .selectFrom("storage_files")
    .select(["merchant_id", "id as file_id"])
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.file_id)
    .where("purpose", "=", "document")
    .where("status", "=", "ready")
    .where(sql<string>`lower(content_type)`, "=", request.contentType)
    .where("size_bytes", "<=", BigInt(request.maxBytes))
    .forShare();

  const row = await trx
    .insertInto("document_indexes")
    .columns(["merchant_id", "file_id"])
    .expression(eligibleFile)
    .onConflict((conflict) => conflict.columns(["merchant_id", "file_id"]).doNothing())
    .returning("file_id")
    .executeTakeFirst();

  return row !== undefined;
}

export async function completeDocumentIndex(
  trx: DatabaseTransaction,
  input: StorageFileTarget & {
    result: ReturnType<typeof PdfIndexChunksSchema.parse>;
    embeddings?: { model: string; vectors: readonly (readonly number[])[] };
  },
): Promise<boolean> {
  const target = normalizeStorageFileTarget(input);
  const { pageCount, chunks } = PdfIndexChunksSchema.parse(input.result);
  const { embeddings } = input;

  if (embeddings && embeddings.vectors.length !== chunks.length) {
    throw new RangeError("Document index requires one embedding per chunk.");
  }

  const row = await trx
    .updateTable("document_indexes")
    .set({
      status: "ready",
      page_count: pageCount,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", target.merchant_id)
    .where("file_id", "=", target.file_id)
    .where("status", "=", "queued")
    .returning("file_id")
    .executeTakeFirst();

  if (!row) return false;

  if (chunks.length > 0) {
    await trx
      .insertInto("document_chunks")
      .values(
        chunks.map((chunk, index) => {
          const vector = embeddings?.vectors[index];
          if (embeddings && vector === undefined) {
            throw new RangeError("Document chunk embedding is missing.");
          }

          return {
            ...target,
            page_number: chunk.page,
            start_offset: chunk.start,
            end_offset: chunk.end,
            content: chunk.text,
            embedding: vector === undefined ? null : JSON.stringify(vector),
            embedding_model: embeddings?.model ?? null,
          };
        }),
      )
      .execute();
  }

  return true;
}

export async function failDocumentIndex(
  trx: DatabaseTransaction,
  input: StorageFileTarget & { failure_code: "unsupported_pdf" | "retry_exhausted" },
): Promise<boolean> {
  const target = normalizeStorageFileTarget(input);

  const row = await trx
    .updateTable("document_indexes")
    .set({
      status: "failed",
      failure_code: input.failure_code,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", target.merchant_id)
    .where("file_id", "=", target.file_id)
    .where("status", "=", "queued")
    .returning("file_id")
    .executeTakeFirst();

  return row !== undefined;
}
