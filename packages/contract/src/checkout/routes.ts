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
  CheckoutSessionParamsSchema,
  CreateCheckoutSessionBodySchema,
  PayCheckoutBodySchema,
  PublicCheckoutParamsSchema,
} from "./requests.js";
import {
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
      summary: "Create",
      security: [{ sessionBearer: [] }, { merchantApiKey: [] }],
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
      security: [{ sessionBearer: [] }, { merchantApiKey: [] }],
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
      security: [{ sessionBearer: [] }, { merchantApiKey: [] }],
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
      security: [{ sessionBearer: [] }, { merchantApiKey: [] }],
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
} satisfies ContractGroup;
