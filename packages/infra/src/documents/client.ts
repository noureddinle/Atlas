import { documentContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { z } from "zod";

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 75_000;

interface DocumentsOperation<Result> {
  method: "POST";
  url: string;
  request: { contentType: string; authHeader: string; maxBytes: number };
  response: { 200: { parse(value: unknown): Result } };
}

type EmbeddingRequest = z.input<typeof documentContract.embedTexts.request.body>;

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing intelligence response body.");

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error("Intelligence response exceeds its limit.");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createDocumentsClient(options: { baseUrl: string; internalSecret: string }) {
  const baseUrl = new URL(options.baseUrl);
  if (
    (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error("Use an HTTP(S) intelligence URL without credentials, a query, or a fragment.");
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;

  async function post<Result>(
    operation: DocumentsOperation<Result>,
    payload: Uint8Array,
    signal?: AbortSignal,
  ): Promise<Result> {
    if (payload.byteLength === 0 || payload.byteLength > operation.request.maxBytes) {
      throw new AppError(
        "validation_error",
        "Document request size is outside the supported range.",
      );
    }

    const deadline = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response: Response | undefined;

    try {
      response = await fetch(new URL(operation.url.slice(1), baseUrl), {
        method: operation.method,
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        headers: {
          Accept: "application/json",
          "Content-Type": operation.request.contentType,
          [operation.request.authHeader]: options.internalSecret,
        },
        body: Buffer.from(payload),
      });

      if (
        operation.request.contentType === "application/pdf" &&
        [400, 413, 415].includes(response.status)
      ) {
        throw new AppError("validation_error", "The intelligence service rejected the PDF.");
      }
      if (response.status !== 200) {
        throw new AppError("service_unavailable", "The intelligence request failed.");
      }

      try {
        return operation.response[200].parse(await readJson(response));
      } catch {
        signal?.throwIfAborted();
        deadline.throwIfAborted();
        throw new AppError("gateway_error", "The intelligence service returned an invalid result.");
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof AppError) throw error;
      throw new AppError(
        "service_unavailable",
        "The intelligence service is temporarily unavailable.",
      );
    } finally {
      await response?.body?.cancel().catch(() => undefined);
    }
  }

  return {
    extractSupplierInvoice(pdf: Uint8Array, signal?: AbortSignal) {
      return post(documentContract.extractSupplierInvoice, pdf, signal);
    },
    readPdfIndexChunks(pdf: Uint8Array, signal?: AbortSignal) {
      return post(documentContract.readPdfIndexChunks, pdf, signal);
    },
    async embedTexts(input: EmbeddingRequest, signal?: AbortSignal) {
      const operation = documentContract.embedTexts;
      const parsed = operation.request.body.safeParse(input);
      if (!parsed.success) {
        throw new AppError("validation_error", "Invalid embedding request.");
      }

      const body = Buffer.from(JSON.stringify(parsed.data), "utf8");
      const result = await post(operation, body, signal);
      if (result.vectors.length !== parsed.data.texts.length) {
        throw new AppError(
          "gateway_error",
          "Documents service returned the wrong number of embeddings.",
        );
      }

      return result;
    },
  };
}

export type DocumentsClient = ReturnType<typeof createDocumentsClient>;
