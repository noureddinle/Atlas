import z from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantModeParamsSchema,
} from "../common/index.js";

import { InvoiceListResponseSchema } from "../invoices/index.js";

import {
  CreateSubscriptionBodySchema,
  ListSubscriptionInvoicesQuerySchema,
  ListSubscriptionsQuerySchema,
  SetSubscriptionCancellationBodySchema,
  SubscriptionParamsSchema,
  UpdateSubscriptionBodySchema,
} from "./requests.js";

import { SubscriptionListResponseSchema, SubscriptionResponseSchema } from "./responses.js";

export const subscriptionsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/subscriptions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "subscriptions:write",
      },
    },
    schema: {
      operationId: "subscriptionsCreate",
      tags: ["subscriptions"],
      summary: "Create pending subscription",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateSubscriptionBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: SubscriptionResponseSchema,
      },
    },
  },

  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/subscriptions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "subscriptions:read",
      },
    },
    schema: {
      operationId: "subscriptionsList",
      tags: ["subscriptions"],
      summary: "List subscriptions",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListSubscriptionsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: SubscriptionListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "subscriptions:read",
      },
    },
    schema: {
      operationId: "subscriptionsGet",
      tags: ["subscriptions"],
      summary: "Get subscription",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: SubscriptionParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: SubscriptionResponseSchema,
      },
    },
  },

  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "subscriptions:read",
      },
    },
    schema: {
      operationId: "subscriptionsStream",
      tags: ["subscriptions"],
      summary: "Stream subscription status and billing schedule",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: SubscriptionParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing SubscriptionStreamEvent messages."),
      },
    },
  },

  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "subscriptions:write",
      },
    },
    schema: {
      operationId: "subscriptionsUpdate",
      tags: ["subscriptions"],
      summary: "Update subscription metadata or future invoice tax settings",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: SubscriptionParamsSchema,
      body: UpdateSubscriptionBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: SubscriptionResponseSchema,
      },
    },
  },

  cancel: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId/cancel",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "subscriptions:write",
      },
    },
    schema: {
      operationId: "subscriptionsCancel",
      tags: ["subscriptions"],
      summary: "Cancel subscription immediately",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: SubscriptionParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: SubscriptionResponseSchema,
      },
    },
  },

  setCancellation: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId/cancellation",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "subscriptions:write",
      },
    },
    schema: {
      operationId: "subscriptionsSetCancellation",
      tags: ["subscriptions"],
      summary: "Schedule or clear end-of-period cancellation",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: SubscriptionParamsSchema,
      body: SetSubscriptionCancellationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: SubscriptionResponseSchema,
      },
    },
  },

  invoices: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/subscriptions/:subscriptionId/invoices",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "invoices:read",
      },
    },
    schema: {
      operationId: "subscriptionsInvoices",
      tags: ["subscriptions"],
      summary: "List subscription invoices",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: SubscriptionParamsSchema,
      querystring: ListSubscriptionInvoicesQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: InvoiceListResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
