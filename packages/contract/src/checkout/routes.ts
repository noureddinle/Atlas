import { z } from "zod";
import { errorResponseSchema } from "../common/errors.js";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  PublicMutationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
  gatewayErrorResponses,
  requestErrorResponses,
} from "../common/responses.js";
import {
  CheckoutOriginParamsSchema,
  CheckoutSessionParamsSchema,
  CreateCheckoutOriginBodySchema,
  CreateCheckoutSessionBodySchema,
  ListCheckoutOriginsQuerySchema,
  PayCheckoutBodySchema,
  PublicCheckoutParamsSchema,
  UpdateCheckoutOriginBodySchema,
} from "./requests.js";
import {
  CheckoutOriginListResponseSchema,
  CheckoutOriginResponseSchema,
  CheckoutSessionListResponseSchema,
  CheckoutSessionResponseSchema,
  CreateCheckoutSessionResponseSchema,
  PayCheckoutResponseSchema,
  PublicCheckoutSessionResponseSchema,
} from "./responses.js";

export const checkoutContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/checkout-sessions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "checkout:write",
      },
    },
    schema: {
      operationId: "checkoutCreate",
      tags: ["checkout"],
      summary: "Create standalone or invoice-backed checkout",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateCheckoutSessionBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CreateCheckoutSessionResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/checkout-sessions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "checkout:read",
      },
    },
    schema: {
      operationId: "checkoutList",
      tags: ["checkout"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: CheckoutSessionListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/checkout-sessions/:checkoutSessionId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "checkout:read",
      },
    },
    schema: {
      operationId: "checkoutGet",
      tags: ["checkout"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: CheckoutSessionParamsSchema,
      response: { ...authenticatedErrorResponses, 200: CheckoutSessionResponseSchema },
    },
  },
  expire: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/checkout-sessions/:checkoutSessionId/expire",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "checkout:write",
      },
    },
    schema: {
      operationId: "checkoutExpire",
      tags: ["checkout"],
      summary: "Expire",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: CheckoutSessionParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: CheckoutSessionResponseSchema,
      },
    },
  },
  publicGet: {
    method: "GET",
    url: "/v1/public/checkout/:checkoutToken",
    config: { access: { kind: "checkout_token" } },
    schema: {
      operationId: "checkoutPublicGet",
      tags: ["checkout"],
      summary: "Public get",
      security: [],
      params: PublicCheckoutParamsSchema,
      response: {
        ...requestErrorResponses,
        401: errorResponseSchema("unauthorized"),
        200: PublicCheckoutSessionResponseSchema,
      },
    },
  },
  publicStream: {
    method: "GET",
    url: "/v1/public/checkout/:checkoutToken/stream",
    config: {
      access: { kind: "checkout_token" },
    },
    schema: {
      operationId: "checkoutPublicStream",
      tags: ["checkout"],
      summary: "Stream public checkout status",
      security: [],
      params: PublicCheckoutParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...requestErrorResponses,
        401: errorResponseSchema("unauthorized"),
        200: z.string().describe("UTF-8 SSE stream of PublicCheckoutStreamEvent messages."),
      },
    },
  },
  pay: {
    method: "POST",
    url: "/v1/public/checkout/:checkoutToken/pay",
    config: { access: { kind: "checkout_token" } },
    schema: {
      operationId: "checkoutPay",
      tags: ["checkout"],
      summary: "Pay",
      security: [],
      headers: PublicMutationHeadersSchema,
      params: PublicCheckoutParamsSchema,
      body: PayCheckoutBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        200: PayCheckoutResponseSchema,
      },
    },
  },
  createOrigin: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/checkout-origins",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "checkoutOriginsCreate",
      tags: ["checkout"],
      summary: "Approve a checkout return origin",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateCheckoutOriginBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CheckoutOriginResponseSchema,
      },
    },
  },
  listOrigins: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/checkout-origins",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "checkoutOriginsList",
      tags: ["checkout"],
      summary: "List checkout return origins",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListCheckoutOriginsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: CheckoutOriginListResponseSchema,
      },
    },
  },
  getOrigin: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/checkout-origins/:checkoutOriginId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "checkoutOriginsGet",
      tags: ["checkout"],
      summary: "Get a checkout return origin",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: CheckoutOriginParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: CheckoutOriginResponseSchema,
      },
    },
  },
  updateOrigin: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/checkout-origins/:checkoutOriginId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "checkoutOriginsUpdate",
      tags: ["checkout"],
      summary: "Activate or deactivate a checkout return origin",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: CheckoutOriginParamsSchema,
      body: UpdateCheckoutOriginBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: CheckoutOriginResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
