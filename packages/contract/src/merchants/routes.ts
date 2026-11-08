import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import {
  CreateMerchantBodySchema,
  UpdateMerchantDraftBodySchema,
  UpdateMerchantProfileBodySchema,
} from "./requests.js";
import { MerchantListResponseSchema, MerchantResponseSchema } from "./responses.js";

export const merchantsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants",
    config: { access: { kind: "session", verifiedEmail: true } },
    schema: {
      operationId: "merchantsCreate",
      tags: ["merchants"],
      summary: "Create",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      body: CreateMerchantBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: MerchantResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants",
    config: { access: { kind: "session", verifiedEmail: true } },
    schema: {
      operationId: "merchantsList",
      tags: ["merchants"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: MerchantListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "merchantsGet",
      tags: ["merchants"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      response: { ...authenticatedErrorResponses, 200: MerchantResponseSchema },
    },
  },
  updateProfile: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "merchantsUpdateProfile",
      tags: ["merchants"],
      summary: "Update profile",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: UpdateMerchantProfileBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MerchantResponseSchema,
      },
    },
  },
  updateDraft: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/draft",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "merchantsUpdateDraft",
      tags: ["merchants"],
      summary: "Update draft",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: UpdateMerchantDraftBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MerchantResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
