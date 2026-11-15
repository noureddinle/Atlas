import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  AccountParamsSchema,
  CreateAccountBodySchema,
  ListAccountsQuerySchema,
} from "./requests.js";
import { AccountListResponseSchema, AccountResponseSchema } from "./responses.js";

export const accountsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountsCreate",
      tags: ["accounts"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateAccountBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: AccountResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountsList",
      tags: ["accounts"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListAccountsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: AccountListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts/:accountId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountsGet",
      tags: ["accounts"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: AccountParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AccountResponseSchema },
    },
  },
  setDefault: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts/:accountId/default",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountsSetDefault",
      tags: ["accounts"],
      summary: "Set default",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: AccountResponseSchema,
      },
    },
  },
  disable: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts/:accountId/disable",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountsDisable",
      tags: ["accounts"],
      summary: "Disable",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: AccountResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
