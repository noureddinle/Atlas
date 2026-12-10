import { errorResponseSchema } from "../common/errors.js";
import { SupplierInvoiceExtractionSchema } from "./schema.js";

export const intelligenceContract = {
  extractSupplierInvoice: {
    method: "POST",
    url: "/internal/documents/supplier-invoice-extractions",
    request: {
      contentType: "application/pdf",
      authHeader: "x-internal-secret",
      maxBytes: 10 * 1024 * 1024,
      maxPages: 30,
    },
    response: {
      200: SupplierInvoiceExtractionSchema,
      400: errorResponseSchema("validation_error"),
      401: errorResponseSchema("unauthorized"),
      413: errorResponseSchema("validation_error"),
      415: errorResponseSchema("validation_error"),
      500: errorResponseSchema("internal_error"),
      502: errorResponseSchema("gateway_error"),
      503: errorResponseSchema("service_unavailable"),
    },
  },
} as const;