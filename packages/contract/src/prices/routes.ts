import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
} from "../common/index.js";

import { ProductParamsSchema } from "../products/index.js";

import {
  ChangePriceStatusBodySchema,
  CreatePriceBodySchema,
  ListPricesQuerySchema,
  PriceParamsSchema,
  UpdatePriceBodySchema,
} from "./requests.js";

import { PriceListResponseSchema, PriceResponseSchema } from "./responses.js";

export const pricesContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/prices",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "pricesCreate",
      tags: ["prices"],
      summary: "Create immutable product price",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ProductParamsSchema,
      body: CreatePriceBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PriceResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/prices",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "pricesList",
      tags: ["prices"],
      summary: "List product prices",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: ProductParamsSchema,
      querystring: ListPricesQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: PriceListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/prices/:priceId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "pricesGet",
      tags: ["prices"],
      summary: "Get price",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: PriceParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PriceResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/prices/:priceId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "pricesUpdate",
      tags: ["prices"],
      summary: "Update price metadata",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PriceParamsSchema,
      body: UpdatePriceBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PriceResponseSchema,
      },
    },
  },

  changeStatus: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/prices/:priceId/status",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "pricesChangeStatus",
      tags: ["prices"],
      summary: "Archive or reactivate price",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PriceParamsSchema,
      body: ChangePriceStatusBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PriceResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
