import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  MerchantModeParamsSchema,
} from "../common/index.js";
import {
  CreateTaxRateBodySchema,
  ListTaxRatesQuerySchema,
  TaxRateParamsSchema,
  UpdateTaxRateBodySchema,
} from "./requests.js";
import { TaxRateListResponseSchema, TaxRateResponseSchema } from "./responses.js";

export const taxRatesContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/tax-rates",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "taxRatesCreate",
      tags: ["tax-rates"],
      summary: "Create tax rate",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateTaxRateBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: TaxRateResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/tax-rates",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "taxRatesList",
      tags: ["tax-rates"],
      summary: "List tax rates",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListTaxRatesQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: TaxRateListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/tax-rates/:taxRateId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "taxRatesGet",
      tags: ["tax-rates"],
      summary: "Get tax rate",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: TaxRateParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: TaxRateResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/tax-rates/:taxRateId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
      },
    },
    schema: {
      operationId: "taxRatesUpdate",
      tags: ["tax-rates"],
      summary: "Update tax rate labels or active status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: TaxRateParamsSchema,
      body: UpdateTaxRateBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: TaxRateResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
