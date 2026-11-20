import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema, MerchantParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import { MerchantOnboardingResponseSchema } from "./onboarding/responses.js";
import {
  CreateMerchantBodySchema,
  UpdateMerchantDraftBodySchema,
  UpdateMerchantProfileBodySchema,
  UpdateMerchantTaxSettingsBodySchema,
} from "./requests.js";
import {
  MerchantListResponseSchema,
  MerchantResponseSchema,
  MerchantTaxSettingsResponseSchema,
} from "./responses.js";

export const merchantsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants",
    config: { access: { kind: "session", verifiedEmail: true } },
    schema: {
      operationId: "merchantsCreate",
      tags: ["merchants"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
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
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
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
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      response: { ...authenticatedErrorResponses, 200: MerchantResponseSchema },
    },
  },
  getOnboarding: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/onboarding",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "merchantsGetOnboarding",
      tags: ["merchants"],
      summary: "Get merchant onboarding progress",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: MerchantOnboardingResponseSchema,
      },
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
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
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
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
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
  getTaxSettings: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/tax-settings",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "merchantsGetTaxSettings",
      tags: ["merchants"],
      summary: "Get merchant tax settings",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: MerchantTaxSettingsResponseSchema,
      },
    },
  },

  updateTaxSettings: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/tax-settings",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "merchantsUpdateTaxSettings",
      tags: ["merchants"],
      summary: "Update merchant tax settings",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: UpdateMerchantTaxSettingsBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MerchantTaxSettingsResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
