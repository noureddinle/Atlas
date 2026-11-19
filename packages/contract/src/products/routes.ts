import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  MerchantModeParamsSchema,
} from "../common/index.js";

import {
  ChangeProductStatusBodySchema,
  CreateProductBodySchema,
  ListProductsQuerySchema,
  ProductParamsSchema,
  UpdateProductBodySchema,
} from "./requests.js";

import { ProductListResponseSchema, ProductResponseSchema } from "./responses.js";

export const productsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/products",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "products:write",
      },
    },
    schema: {
      operationId: "productsCreate",
      tags: ["products"],
      summary: "Create product",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateProductBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: ProductResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "products:read",
      },
    },
    schema: {
      operationId: "productsList",
      tags: ["products"],
      summary: "List products",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListProductsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: ProductListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products/:productId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "products:read",
      },
    },
    schema: {
      operationId: "productsGet",
      tags: ["products"],
      summary: "Get product",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: ProductParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: ProductResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "products:write",
      },
    },
    schema: {
      operationId: "productsUpdate",
      tags: ["products"],
      summary: "Update product details",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ProductParamsSchema,
      body: UpdateProductBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: ProductResponseSchema,
      },
    },
  },

  changeStatus: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/status",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "products:write",
      },
    },
    schema: {
      operationId: "productsChangeStatus",
      tags: ["products"],
      summary: "Archive or reactivate product",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ProductParamsSchema,
      body: ChangeProductStatusBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: ProductResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
