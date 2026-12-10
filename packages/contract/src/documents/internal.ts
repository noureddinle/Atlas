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

const pdfErrors = {
  400: errorResponseSchema("validation_error"),
  401: errorResponseSchema("unauthorized"),
  413: errorResponseSchema("validation_error"),
  415: errorResponseSchema("validation_error"),
  500: errorResponseSchema("internal_error"),
};

const PdfPageNumberSchema = z.int().min(1).max(MAX_PDF_PAGES);

const PdfIndexChunkSchema = z
  .strictObject({
    page: PdfPageNumberSchema,
    start: z.int().nonnegative(),
    end: z.int().positive(),
    text: z.string().min(1).max(MAX_CHUNK_CHARS * 2),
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
  .refine(
    ({ pageCount, chunks }) => chunks.every(({ page }) => page <= pageCount),
    { path: ["chunks"], message: "Chunk page exceeds the PDF page count." },
  );

export const intelligenceContract = {
  extractSupplierInvoice: {
    method: "POST",
    url: "/internal/documents/supplier-invoice-extractions",
    request: pdfRequest,
    response: {
      ...pdfErrors,
      200: SupplierInvoiceExtractionSchema,
      502: errorResponseSchema("gateway_error"),
      503: errorResponseSchema("service_unavailable"),
    },
  },
  readPdfIndexChunks: {
    method: "POST",
    url: "/internal/documents/pdf-index-chunks",
    request: pdfRequest,
    response: {
      ...pdfErrors,
      200: PdfIndexChunksSchema,
    },
  },
} as const;