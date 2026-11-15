import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import { CreatePaymentBodySchema, PaymentParamsSchema } from "./requests.js";
import {
  PaymentEventListResponseSchema,
  PaymentListResponseSchema,
  PaymentResponseSchema,
} from "./responses.js";

export const paymentsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/payments",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "payments:write",
      },
    },
    schema: {
      operationId: "paymentsCreate",
      tags: ["payments"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreatePaymentBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PaymentResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payments",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "paymentsList",
      tags: ["payments"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: PaymentListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payments/:paymentId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "paymentsGet",
      tags: ["payments"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PaymentParamsSchema,
      response: { ...authenticatedErrorResponses, 200: PaymentResponseSchema },
    },
  },
  events: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payments/:paymentId/events",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "paymentsEvents",
      tags: ["payments"],
      summary: "Events",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PaymentParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: PaymentEventListResponseSchema },
    },
  },
  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payments/:paymentId/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "paymentsStream",
      tags: ["payments"],
      summary: "Stream payment status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PaymentParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing PaymentStreamEvent messages."),
      },
    },
  },
} satisfies ContractGroup;
