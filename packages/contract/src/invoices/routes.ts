import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantModeParamsSchema,
} from "../common/index.js";

import {
  CreateInvoiceBodySchema,
  InvoiceParamsSchema,
  ListInvoicePaymentsQuerySchema,
  ListInvoicesQuerySchema,
  ReplaceInvoiceItemsBodySchema,
  UpdateInvoiceDraftBodySchema,
  UpdateInvoiceMetadataBodySchema,
} from "./requests.js";

import {
  InvoiceBalanceResponseSchema,
  InvoiceDetailsResponseSchema,
  InvoiceItemListResponseSchema,
  InvoiceListResponseSchema,
  InvoicePaymentListResponseSchema,
  InvoiceResponseSchema,
} from "./responses.js";

export const invoicesContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/invoices",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesCreate",
      tags: ["invoices"],
      summary: "Create draft invoice",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateInvoiceBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: InvoiceResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "invoicesList",
      tags: ["invoices"],
      summary: "List invoices",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListInvoicesQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoiceListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "invoicesGet",
      tags: ["invoices"],
      summary: "Get invoice and authorized billing details",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvoiceParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoiceDetailsResponseSchema,
      },
    },
  },

  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "invoicesStream",
      tags: ["invoices"],
      summary: "Stream invoice status and collection balance",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvoiceParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing InvoiceStreamEvent messages."),
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesUpdate",
      tags: ["invoices"],
      summary: "Update draft invoice fields",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: UpdateInvoiceDraftBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  updateMetadata: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/metadata",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesUpdateMetadata",
      tags: ["invoices"],
      summary: "Update invoice metadata",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: UpdateInvoiceMetadataBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  items: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/items",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "invoicesItems",
      tags: ["invoices"],
      summary: "List invoice line snapshots",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvoiceParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoiceItemListResponseSchema,
      },
    },
  },

  replaceItems: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/items",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesReplaceItems",
      tags: ["invoices"],
      summary: "Replace draft invoice lines",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: ReplaceInvoiceItemsBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  finalize: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/finalize",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesFinalize",
      tags: ["invoices"],
      summary: "Issue invoice and freeze its contents",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  void: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/void",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesVoid",
      tags: ["invoices"],
      summary: "Void invoice without capture receipts",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  markUncollectible: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/uncollectible",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "invoices:write",
      },
    },
    schema: {
      operationId: "invoicesMarkUncollectible",
      tags: ["invoices"],
      summary: "Mark open invoice uncollectible",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvoiceParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvoiceResponseSchema,
      },
    },
  },

  balance: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/balance",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "invoicesBalance",
      tags: ["invoices"],
      summary: "Get original invoice capture balance",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvoiceParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoiceBalanceResponseSchema,
      },
    },
  },

  payments: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/invoices/:invoiceId/payments",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "invoicesPayments",
      tags: ["invoices"],
      summary: "List invoice capture receipts",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvoiceParamsSchema,
      querystring: ListInvoicePaymentsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoicePaymentListResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
