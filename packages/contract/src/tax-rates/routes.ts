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
        apiKeyPermission: "tax_rates:write",
      },
    },
    schema: {
      operationId: "taxRatesCreate",
      tags: ["tax-rates"],
      summary: "Create tax rate",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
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
        apiKeyPermission: "tax_rates:read",
      },
    },
    schema: {
      operationId: "taxRatesList",
      tags: ["tax-rates"],
      summary: "List tax rates",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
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
        apiKeyPermission: "tax_rates:read",
      },
    },
    schema: {
      operationId: "taxRatesGet",
      tags: ["tax-rates"],
      summary: "Get tax rate",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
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
        apiKeyPermission: "tax_rates:write",
      },
    },
    schema: {
      operationId: "taxRatesUpdate",
      tags: ["tax-rates"],
      summary: "Update tax rate labels or active status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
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
