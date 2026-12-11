import { documentContract, type IndexDocumentPayload } from "@atlas/contract";
import {
  completeDocumentIndex,
  type DatabaseClient,
  failDocumentIndex,
  findQueuedDocumentIndexFile,
  withTransaction,
} from "@atlas/db";
import { indexDocumentJob, type JobHandler, type ObjectStorage } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { createDocumentsClient } from "../../clients/documents.js";

const MAX_PDF_BYTES = BigInt(documentContract.readPdfIndexChunks.request.maxBytes);

interface DocumentIndexHandlerOptions {
  db: DatabaseClient;
  storage: Pick<ObjectStorage, "get">;
  intelligence: Pick<ReturnType<typeof createDocumentsClient>, "readPdfIndexChunks">;
}

async function readPdf(
  storage: DocumentIndexHandlerOptions["storage"],
  source: { object_key: string; size_bytes: bigint; etag: string },
  signal: AbortSignal,
): Promise<Buffer> {
  if (source.size_bytes < 1n || source.size_bytes > MAX_PDF_BYTES) {
    throw new AppError("validation_error", "PDF size is outside the indexing limit.");
  }

  const expectedSize = Number(source.size_bytes);
  const download = new AbortController();

  try {
    const object = await storage.get({
      key: source.object_key,
      signal: AbortSignal.any([signal, download.signal]),
    });
    if (!object || object.etag !== source.etag || object.sizeBytes !== expectedSize) {
      throw new AppError("service_unavailable", "The uploaded PDF could not be verified.");
    }

    const pdf = Buffer.alloc(expectedSize);
    let offset = 0;

    for await (const chunk of object.body) {
      signal.throwIfAborted();
      if (chunk.byteLength > pdf.length - offset) {
        throw new AppError("service_unavailable", "The uploaded PDF size changed.");
      }
      pdf.set(chunk, offset);
      offset += chunk.byteLength;
    }

    if (offset !== expectedSize) {
      throw new AppError("service_unavailable", "The uploaded PDF download was incomplete.");
    }

    return pdf;
  } finally {
    download.abort();
  }
}

export function createDocumentIndexHandler({
  db,
  storage,
  intelligence,
}: DocumentIndexHandlerOptions): JobHandler<IndexDocumentPayload> {
  return async ({ merchantId, fileId }, { signal, attempt, logger }) => {
    signal.throwIfAborted();
    const target = { merchant_id: merchantId, file_id: fileId };
    const source = await findQueuedDocumentIndexFile(db, target);
    if (!source) return;

    try {
      const pdf = await readPdf(storage, source, signal);
      const result = await intelligence.readPdfIndexChunks(pdf, signal);
      signal.throwIfAborted();

      const completed = await withTransaction(db, (trx) =>
        completeDocumentIndex(trx, { ...target, result }),
      );

      if (completed) {
        logger.info({ merchantId, fileId, chunks: result.chunks.length }, "Document indexed");
      }
    } catch (error) {
      signal.throwIfAborted();

      const unsupported = error instanceof AppError && error.code === "validation_error";
      if (!unsupported && attempt < indexDocumentJob.queue.retryLimit) throw error;

      const failureCode = unsupported ? "unsupported_pdf" : "retry_exhausted";
      const failed = await withTransaction(db, (trx) =>
        failDocumentIndex(trx, { ...target, failure_code: failureCode }),
      );

      if (failed) {
        logger.warn({ merchantId, fileId, failureCode }, "Document indexing failed");
        if (!unsupported) throw error;
      }
    }
  };
}