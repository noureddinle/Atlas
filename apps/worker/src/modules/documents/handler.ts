import {
  DOCUMENT_EMBEDDING_DIMENSIONS,
  documentContract,
  type IndexDocumentPayload,
} from "@atlas/contract";
import {
  completeDocumentIndex,
  type DatabaseClient,
  failDocumentIndex,
  findQueuedDocumentIndexFile,
  withTransaction,
} from "@atlas/db";
import {
  type DocumentsClient,
  indexDocumentJob,
  type JobHandler,
  type ObjectStorage,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";

const MAX_PDF_BYTES = BigInt(documentContract.readPdfIndexChunks.request.maxBytes);

interface DocumentIndexHandlerOptions {
  db: DatabaseClient;
  storage: Pick<ObjectStorage, "get">;
  intelligence: Pick<DocumentsClient, "readPdfIndexChunks" | "embedTexts">;
  embeddingModel?: string;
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

async function embedDocumentChunks(
  intelligence: Pick<DocumentsClient, "embedTexts">,
  texts: string[],
  model: string,
  signal: AbortSignal,
) {
  const { maxTexts } = documentContract.embedTexts.request;
  const vectors: number[][] = [];

  for (let start = 0; start < texts.length; start += maxTexts) {
    signal.throwIfAborted();
    const batch = await intelligence.embedTexts(
      { purpose: "document", texts: texts.slice(start, start + maxTexts) },
      signal,
    );
    if (batch.model !== model || batch.dimensions !== DOCUMENT_EMBEDDING_DIMENSIONS) {
      throw new AppError("gateway_error", "Unexpected document embedding model or dimensions.");
    }
    vectors.push(...batch.vectors);
  }

  return { model, vectors };
}

export function createDocumentIndexHandler({
  db,
  storage,
  intelligence,
  embeddingModel,
}: DocumentIndexHandlerOptions): JobHandler<IndexDocumentPayload> {
  return async ({ merchantId, fileId }, { signal, attempt, logger }) => {
    signal.throwIfAborted();
    const target = { merchant_id: merchantId, file_id: fileId };
    const source = await findQueuedDocumentIndexFile(db, target);
    if (!source) return;

    let readingPdf = true;
    try {
      const pdf = await readPdf(storage, source, signal);
      const result = await intelligence.readPdfIndexChunks(pdf, signal);
      readingPdf = false;
      const embeddings =
        embeddingModel === undefined
          ? undefined
          : await embedDocumentChunks(
              intelligence,
              result.chunks.map(({ text }) => text),
              embeddingModel,
              signal,
            );
      signal.throwIfAborted();

      const completed = await withTransaction(db, (trx) =>
        completeDocumentIndex(trx, {
          ...target,
          result,
          ...(embeddings === undefined ? {} : { embeddings }),
        }),
      );

      if (completed) {
        logger.info({ merchantId, fileId, chunks: result.chunks.length }, "Document indexed");
      }
    } catch (error) {
      signal.throwIfAborted();

      const unsupported =
        readingPdf && error instanceof AppError && error.code === "validation_error";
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
