import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import {
  CheckoutOriginParamsSchema,
  CreateCheckoutOriginBodySchema,
  ListCheckoutOriginsQuerySchema,
  UpdateCheckoutOriginBodySchema,
} from "./requests.js";
import { CheckoutOriginListResponseSchema, CheckoutOriginResponseSchema } from "./responses.js";

export const checkoutOriginsContract = {
  create: {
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
      tags: ["checkout-origins"],
      summary: "Approve a checkout return origin",
      security: [{ sessionBearer: [] }],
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
  list: {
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
      tags: ["checkout-origins"],
      summary: "List checkout return origins",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListCheckoutOriginsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: CheckoutOriginListResponseSchema,
      },
    },
  },
  get: {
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
      tags: ["checkout-origins"],
      summary: "Get a checkout return origin",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: CheckoutOriginParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: CheckoutOriginResponseSchema,
      },
    },
  },
  update: {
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
      tags: ["checkout-origins"],
      summary: "Activate or deactivate a checkout return origin",
      security: [{ sessionBearer: [] }],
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
