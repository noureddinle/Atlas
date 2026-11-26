import {
  type AccessPolicy,
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantParamsSchema,
} from "../common/index.js";
import {
  CreatePotBodySchema,
  CreatePotTransferBodySchema,
  ListPotsQuerySchema,
  ListPotTransfersQuerySchema,
  PotParamsSchema,
  PotTransferParamsSchema,
  UpdatePotBodySchema,
} from "./requests.js";
import {
  PotBalanceResponseSchema,
  PotListResponseSchema,
  PotResponseSchema,
  PotTransferListResponseSchema,
  PotTransferResponseSchema,
} from "./responses.js";

const readAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin", "developer", "viewer"],
  apiKeyPermission: "pots:read",
} satisfies AccessPolicy;

const writeAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin"],
  apiKeyPermission: "pots:write",
} satisfies AccessPolicy;

const security: Record<string, string[]>[] = [
  { sessionBearer: [] },
  { sessionCookie: [] },
  { merchantApiKey: [] },
];

export const potsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/pots",
    config: { access: writeAccess },
    schema: {
      operationId: "potsCreate",
      tags: ["pots"],
      summary: "Create pot",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreatePotBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PotResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/pots",
    config: { access: readAccess },
    schema: {
      operationId: "potsList",
      tags: ["pots"],
      summary: "List pots",
      security,
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListPotsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: PotListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/pots/:potId",
    config: { access: readAccess },
    schema: {
      operationId: "potsGet",
      tags: ["pots"],
      summary: "Get pot",
      security,
      headers: AuthorizationHeadersSchema,
      params: PotParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PotResponseSchema,
      },
    },
  },

  balance: {
    method: "GET",
    url: "/v1/merchants/:merchantId/pots/:potId/balance",
    config: { access: readAccess },
    schema: {
      operationId: "potsBalance",
      tags: ["pots"],
      summary: "Get pot balance",
      security,
      headers: AuthorizationHeadersSchema,
      params: PotParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PotBalanceResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/pots/:potId",
    config: { access: writeAccess },
    schema: {
      operationId: "potsUpdate",
      tags: ["pots"],
      summary: "Update pot",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: PotParamsSchema,
      body: UpdatePotBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PotResponseSchema,
      },
    },
  },

  close: {
    method: "POST",
    url: "/v1/merchants/:merchantId/pots/:potId/close",
    config: { access: writeAccess },
    schema: {
      operationId: "potsClose",
      tags: ["pots"],
      summary: "Close empty pot",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: PotParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PotResponseSchema,
      },
    },
  },

  createTransfer: {
    method: "POST",
    url: "/v1/merchants/:merchantId/pots/:potId/transfers",
    config: { access: writeAccess },
    schema: {
      operationId: "potsCreateTransfer",
      tags: ["pots"],
      summary: "Create pot transfer",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: PotParamsSchema,
      body: CreatePotTransferBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PotTransferResponseSchema,
      },
    },
  },

  listTransfers: {
    method: "GET",
    url: "/v1/merchants/:merchantId/pots/:potId/transfers",
    config: { access: readAccess },
    schema: {
      operationId: "potsListTransfers",
      tags: ["pots"],
      summary: "List pot transfers",
      security,
      headers: AuthorizationHeadersSchema,
      params: PotParamsSchema,
      querystring: ListPotTransfersQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: PotTransferListResponseSchema,
      },
    },
  },

  getTransfer: {
    method: "GET",
    url: "/v1/merchants/:merchantId/pots/:potId/transfers/:transferId",
    config: { access: readAccess },
    schema: {
      operationId: "potsGetTransfer",
      tags: ["pots"],
      summary: "Get pot transfer",
      security,
      headers: AuthorizationHeadersSchema,
      params: PotTransferParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PotTransferResponseSchema,
      },
    },
  },

  cancelTransfer: {
    method: "POST",
    url: "/v1/merchants/:merchantId/pots/:potId/transfers/:transferId/cancel",
    config: { access: writeAccess },
    schema: {
      operationId: "potsCancelTransfer",
      tags: ["pots"],
      summary: "Cancel pending pot transfer",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: PotTransferParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PotTransferResponseSchema,
      },
    },
  },
} satisfies ContractGroup;