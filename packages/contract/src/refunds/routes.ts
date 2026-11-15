import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { ListRefundsQuerySchema, RefundParamsSchema, RequestRefundBodySchema } from "./requests.js";
import { RefundListResponseSchema, RefundResponseSchema } from "./responses.js";

export const refundsContract = {
  request: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/refunds",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "refunds:write",
      },
    },
    schema: {
      operationId: "refundsRequest",
      tags: ["refunds"],
      summary: "Request",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: RequestRefundBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: RefundResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/refunds",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "refunds:read",
      },
    },
    schema: {
      operationId: "refundsList",
      tags: ["refunds"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListRefundsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: RefundListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/refunds/:refundId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "refunds:read",
      },
    },
    schema: {
      operationId: "refundsGet",
      tags: ["refunds"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: RefundParamsSchema,
      response: { ...authenticatedErrorResponses, 200: RefundResponseSchema },
    },
  },
  cancel: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/refunds/:refundId/cancel",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "refunds:write",
      },
    },
    schema: {
      operationId: "refundsCancel",
      tags: ["refunds"],
      summary: "Cancel",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: RefundParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: RefundResponseSchema,
      },
    },
  },
  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/refunds/:refundId/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "refunds:read",
      },
    },
    schema: {
      operationId: "refundsStream",
      tags: ["refunds"],
      summary: "Stream refund status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: RefundParamsSchema,
      responseContentTypes: { 200: "text/event-stream" },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing RefundStreamEvent messages."),
      },
    },
  },
} satisfies ContractGroup;
