import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
} from "../common/index.js";

import { ProductParamsSchema } from "../products/index.js";

import {
  ChangePlanStatusBodySchema,
  CreatePlanBodySchema,
  ListPlansQuerySchema,
  PlanParamsSchema,
  UpdatePlanBodySchema,
} from "./requests.js";

import { PlanListResponseSchema, PlanResponseSchema } from "./responses.js";

export const plansContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/plans",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "plans:write",
      },
    },
    schema: {
      operationId: "plansCreate",
      tags: ["plans"],
      summary: "Create product plan",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: ProductParamsSchema,
      body: CreatePlanBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PlanResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/plans",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "plans:read",
      },
    },
    schema: {
      operationId: "plansList",
      tags: ["plans"],
      summary: "List product plans",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: ProductParamsSchema,
      querystring: ListPlansQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: PlanListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/plans/:planId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "plans:read",
      },
    },
    schema: {
      operationId: "plansGet",
      tags: ["plans"],
      summary: "Get plan",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PlanParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PlanResponseSchema,
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/plans/:planId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "plans:write",
      },
    },
    schema: {
      operationId: "plansUpdate",
      tags: ["plans"],
      summary: "Update plan details",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PlanParamsSchema,
      body: UpdatePlanBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PlanResponseSchema,
      },
    },
  },

  changeStatus: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/products/:productId/plans/:planId/status",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "plans:write",
      },
    },
    schema: {
      operationId: "plansChangeStatus",
      tags: ["plans"],
      summary: "Archive or reactivate plan",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PlanParamsSchema,
      body: ChangePlanStatusBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PlanResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
