import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { AccessPolicy, ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  AccountApplicationParamsSchema,
  CreateAccountApplicationBodySchema,
  ListAccountApplicationsQuerySchema,
  UpdateAccountApplicationBodySchema,
} from "./requests.js";
import {
  AccountApplicationListResponseSchema,
  AccountApplicationResponseSchema,
} from "./responses.js";

// Account applications are session-only for owners and admins.
const access = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin"],
} satisfies AccessPolicy;

const security: Record<string, string[]>[] = [{ sessionBearer: [] }, { sessionCookie: [] }];

const mutationErrors = { ...authenticatedErrorResponses, ...conflictErrorResponses };

export const accountApplicationsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts/applications",
    config: { access },
    schema: {
      operationId: "accountApplicationsCreate",
      tags: ["accounts"],
      summary: "Start an account application draft",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateAccountApplicationBodySchema,
      response: { ...mutationErrors, 201: AccountApplicationResponseSchema },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts/applications",
    config: { access },
    schema: {
      operationId: "accountApplicationsList",
      tags: ["accounts"],
      summary: "List account applications",
      security,
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListAccountApplicationsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: AccountApplicationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts/applications/:applicationId",
    config: { access },
    schema: {
      operationId: "accountApplicationsGet",
      tags: ["accounts"],
      summary: "Get an account application",
      security,
      headers: AuthorizationHeadersSchema,
      params: AccountApplicationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AccountApplicationResponseSchema },
    },
  },
  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/accounts/applications/:applicationId",
    config: { access },
    schema: {
      operationId: "accountApplicationsUpdate",
      tags: ["accounts"],
      summary: "Update a draft application",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountApplicationParamsSchema,
      body: UpdateAccountApplicationBodySchema,
      response: { ...mutationErrors, 200: AccountApplicationResponseSchema },
    },
  },
  submit: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts/applications/:applicationId/submit",
    config: { access },
    schema: {
      operationId: "accountApplicationsSubmit",
      tags: ["accounts"],
      summary: "Submit a draft application to the partner",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountApplicationParamsSchema,
      body: EmptyBodySchema,
      response: { ...mutationErrors, 200: AccountApplicationResponseSchema },
    },
  },
} satisfies ContractGroup;
