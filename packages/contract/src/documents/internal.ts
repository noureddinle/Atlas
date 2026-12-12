import { z } from "zod";
import { errorResponseSchema } from "../common/errors.js";
import { SupplierInvoiceExtractionSchema } from "./schema.js";

const MAX_PDF_PAGES = 30;
const MAX_CHUNK_CHARS = 1_200;

const pdfRequest = {
  contentType: "application/pdf",
  authHeader: "x-internal-secret",
  maxBytes: 10 * 1024 * 1024,
  maxPages: MAX_PDF_PAGES,
} as const;

const internalErrors = {
  400: errorResponseSchema("validation_error"),
  401: errorResponseSchema("unauthorized"),
  413: errorResponseSchema("validation_error"),
  415: errorResponseSchema("validation_error"),
  500: errorResponseSchema("internal_error"),
  503: errorResponseSchema("service_unavailable"),
};

const PdfPageNumberSchema = z.int().min(1).max(MAX_PDF_PAGES);

export const PdfIndexChunkSchema = z
  .strictObject({
    page: PdfPageNumberSchema,
    start: z.int().nonnegative(),
    end: z.int().positive(),
    text: z
      .string()
      .min(1)
      .max(MAX_CHUNK_CHARS * 2),
  })
  .refine(({ start, end, text }) => {
    const chars = Array.from(text).length;
    return chars <= MAX_CHUNK_CHARS && end - start === chars;
  }, "Chunk offsets must match the text length in Unicode code points.");

const PdfIndexChunksSchema = z
  .strictObject({
    pageCount: PdfPageNumberSchema,
    chunks: z.array(PdfIndexChunkSchema).max(512),
  })
  .refine(({ pageCount, chunks }) => chunks.every(({ page }) => page <= pageCount), {
    path: ["chunks"],
    message: "Chunk page exceeds the PDF page count.",
  });

const MAX_EMBEDDING_BATCH_SIZE = 16;
const MAX_EMBEDDING_DIMENSIONS = 4_096;
export const DOCUMENT_EMBEDDING_DIMENSIONS = 1_024;

const EmbeddingTextSchema = z
  .string()
  .max(MAX_CHUNK_CHARS * 2)
  .refine(
    (text) => text.trim().length > 0 && Array.from(text).length <= MAX_CHUNK_CHARS,
    "Embedding text must contain between 1 and 1200 characters.",
  );

const TextEmbeddingRequestSchema = z
  .strictObject({
    purpose: z.enum(["document", "query"]),
    texts: z.array(EmbeddingTextSchema).min(1).max(MAX_EMBEDDING_BATCH_SIZE),
  })
  .refine(({ purpose, texts }) => purpose !== "query" || texts.length === 1, {
    path: ["texts"],
    message: "A search query requires exactly one text.",
  });

const TextEmbeddingResponseSchema = z
  .strictObject({
    model: z.string().trim().min(1).max(256),
    dimensions: z.int().min(1).max(MAX_EMBEDDING_DIMENSIONS),
    vectors: z
      .array(z.array(z.number()).min(1).max(MAX_EMBEDDING_DIMENSIONS))
      .min(1)
      .max(MAX_EMBEDDING_BATCH_SIZE),
  })
  .refine(
    ({ dimensions, vectors }) =>
      vectors.every(
        (vector) => vector.length === dimensions && vector.some((value) => value !== 0),
      ),
    {
      path: ["vectors"],
      message: "Each vector must be nonzero and match the declared dimensions.",
    },
  );

export const documentContract = {
  extractSupplierInvoice: {
    method: "POST",
    url: "/internal/documents/supplier-invoice-extractions",
    request: pdfRequest,
    response: {
      ...internalErrors,
      200: SupplierInvoiceExtractionSchema,
      502: errorResponseSchema("gateway_error"),
    },
  },
  readPdfIndexChunks: {
    method: "POST",
    url: "/internal/documents/pdf-index-chunks",
    request: pdfRequest,
    response: {
      ...internalErrors,
      200: PdfIndexChunksSchema,
    },
  },

  embedTexts: {
    method: "POST",
    url: "/internal/documents/embeddings",
    request: {
      contentType: "application/json",
      authHeader: "x-internal-secret",
      maxBytes: 128 * 1024,
      maxTexts: MAX_EMBEDDING_BATCH_SIZE,
      body: TextEmbeddingRequestSchema,
    },
    response: {
      ...internalErrors,
      200: TextEmbeddingResponseSchema,
      502: errorResponseSchema("gateway_error"),
    },
  },
} as const;
