import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { PayoutParamsSchema, PayoutQuoteQuerySchema, RequestPayoutBodySchema } from "./requests.js";
import {
  PayoutListResponseSchema,
  PayoutQuoteResponseSchema,
  PayoutResponseSchema,
} from "./responses.js";

export const payoutsContract = {
  quote: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payouts/quote",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "payouts:write",
      },
    },
    schema: {
      operationId: "payoutsQuote",
      tags: ["payouts"],
      summary: "Quote payout fee and total",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PayoutQuoteQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PayoutQuoteResponseSchema,
      },
    },
  },
  request: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/payouts",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "payouts:write",
      },
    },
    schema: {
      operationId: "payoutsRequest",
      tags: ["payouts"],
      summary: "Request",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: RequestPayoutBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PayoutResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payouts",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payouts:read",
      },
    },
    schema: {
      operationId: "payoutsList",
      tags: ["payouts"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: PayoutListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payouts/:payoutId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payouts:read",
      },
    },
    schema: {
      operationId: "payoutsGet",
      tags: ["payouts"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PayoutParamsSchema,
      response: { ...authenticatedErrorResponses, 200: PayoutResponseSchema },
    },
  },
  cancel: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/payouts/:payoutId/cancel",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "payouts:write",
      },
    },
    schema: {
      operationId: "payoutsCancel",
      tags: ["payouts"],
      summary: "Cancel",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PayoutParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PayoutResponseSchema,
      },
    },
  },
  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payouts/:payoutId/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payouts:read",
      },
    },
    schema: {
      operationId: "payoutsStream",
      tags: ["payouts"],
      summary: "Stream payout status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PayoutParamsSchema,
      responseContentTypes: { 200: "text/event-stream" },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing PayoutStreamEvent messages."),
      },
    },
  },
} satisfies ContractGroup;
