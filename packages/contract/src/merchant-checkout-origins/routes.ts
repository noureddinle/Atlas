import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
} from "../common/responses.js";
import {
  CreateMerchantCheckoutOriginBodySchema,
  ListMerchantCheckoutOriginsQuerySchema,
  MerchantCheckoutOriginParamsSchema,
  UpdateMerchantCheckoutOriginBodySchema,
} from "./requests.js";
import {
  MerchantCheckoutOriginListResponseSchema,
  MerchantCheckoutOriginResponseSchema,
} from "./responses.js";

export const merchantCheckoutOriginsContract = {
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
      operationId: "merchantCheckoutOriginsCreate",
      tags: ["checkout-origins"],
      summary: "Approve a checkout return origin",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateMerchantCheckoutOriginBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: MerchantCheckoutOriginResponseSchema,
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
      operationId: "merchantCheckoutOriginsList",
      tags: ["checkout-origins"],
      summary: "List checkout return origins",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListMerchantCheckoutOriginsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: MerchantCheckoutOriginListResponseSchema,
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
      operationId: "merchantCheckoutOriginsGet",
      tags: ["checkout-origins"],
      summary: "Get a checkout return origin",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantCheckoutOriginParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: MerchantCheckoutOriginResponseSchema,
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
      operationId: "merchantCheckoutOriginsUpdate",
      tags: ["checkout-origins"],
      summary: "Activate or deactivate a checkout return origin",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantCheckoutOriginParamsSchema,
      body: UpdateMerchantCheckoutOriginBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MerchantCheckoutOriginResponseSchema,
      },
    },
  },
} satisfies ContractGroup;