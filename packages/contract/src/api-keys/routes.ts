import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { ApiKeyParamsSchema, CreateApiKeyBodySchema, RenameApiKeyBodySchema } from "./requests.js";
import {
  ApiKeyListResponseSchema,
  ApiKeyResponseSchema,
  CreateApiKeyResponseSchema,
} from "./responses.js";

export const apiKeysContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/api-keys",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysCreate",
      tags: ["api-keys"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateApiKeyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CreateApiKeyResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/api-keys",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysList",
      tags: ["api-keys"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: ApiKeyListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/api-keys/:apiKeyId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysGet",
      tags: ["api-keys"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: ApiKeyParamsSchema,
      response: { ...authenticatedErrorResponses, 200: ApiKeyResponseSchema },
    },
  },
  rename: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/api-keys/:apiKeyId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysRename",
      tags: ["api-keys"],
      summary: "Rename",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ApiKeyParamsSchema,
      body: RenameApiKeyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: ApiKeyResponseSchema,
      },
    },
  },
  revoke: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/api-keys/:apiKeyId/revoke",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysRevoke",
      tags: ["api-keys"],
      summary: "Revoke",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ApiKeyParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: ApiKeyResponseSchema,
      },
    },
  },
  rotate: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/api-keys/:apiKeyId/rotate",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "apiKeysRotate",
      tags: ["api-keys"],
      summary: "Rotate",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ApiKeyParamsSchema,
      body: CreateApiKeyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CreateApiKeyResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
