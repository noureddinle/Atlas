import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantParamsSchema,
} from "../common/index.js";
import {
  CreateEarmarkBodySchema,
  EarmarkParamsSchema,
  ListEarmarksQuerySchema,
  UpdateEarmarkBodySchema,
} from "./requests.js";
import {
  EarmarkListResponseSchema,
  EarmarkResponseSchema,
} from "./responses.js";

export const earmarksContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/earmarks",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "earmarks:write",
      },
    },
    schema: {
      operationId: "earmarksCreate",
      tags: ["earmarks"],
      summary: "Create earmark",
      security: [
        { sessionBearer: [] },
        { sessionCookie: [] },
        { merchantApiKey: [] },
      ],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateEarmarkBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: EarmarkResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/earmarks",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "earmarks:read",
      },
    },
    schema: {
      operationId: "earmarksList",
      tags: ["earmarks"],
      summary: "List earmarks",
      security: [
        { sessionBearer: [] },
        { sessionCookie: [] },
        { merchantApiKey: [] },
      ],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListEarmarksQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: EarmarkListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/earmarks/:earmarkId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "earmarks:read",
      },
    },
    schema: {
      operationId: "earmarksGet",
      tags: ["earmarks"],
      summary: "Get earmark",
      security: [
        { sessionBearer: [] },
        { sessionCookie: [] },
        { merchantApiKey: [] },
      ],
      headers: AuthorizationHeadersSchema,
      params: EarmarkParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: EarmarkResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/earmarks/:earmarkId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "earmarks:write",
      },
    },
    schema: {
      operationId: "earmarksUpdate",
      tags: ["earmarks"],
      summary: "Update earmark",
      security: [
        { sessionBearer: [] },
        { sessionCookie: [] },
        { merchantApiKey: [] },
      ],
      headers: AuthenticatedMutationHeadersSchema,
      params: EarmarkParamsSchema,
      body: UpdateEarmarkBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: EarmarkResponseSchema,
      },
    },
  },

  archive: {
    method: "POST",
    url: "/v1/merchants/:merchantId/earmarks/:earmarkId/archive",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "earmarks:write",
      },
    },
    schema: {
      operationId: "earmarksArchive",
      tags: ["earmarks"],
      summary: "Archive earmark",
      security: [
        { sessionBearer: [] },
        { sessionCookie: [] },
        { merchantApiKey: [] },
      ],
      headers: AuthenticatedMutationHeadersSchema,
      params: EarmarkParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: EarmarkResponseSchema,
      },
    },
  },
} satisfies ContractGroup;