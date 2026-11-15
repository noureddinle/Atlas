import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  AcknowledgedResponseSchema,
  authenticatedErrorResponses,
  conflictErrorResponses,
  DeletedResponseSchema,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  CreateWebhookEndpointBodySchema,
  ListWebhookEndpointsQuerySchema,
  UpdateWebhookEndpointBodySchema,
  WebhookDeliveryParamsSchema,
  WebhookEndpointParamsSchema,
} from "./requests.js";
import {
  CreateWebhookEndpointResponseSchema,
  RotateWebhookSecretResponseSchema,
  WebhookDeliveryListResponseSchema,
  WebhookDeliveryResponseSchema,
  WebhookEndpointListResponseSchema,
  WebhookEndpointResponseSchema,
} from "./responses.js";

export const webhooksContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:write",
      },
    },
    schema: {
      operationId: "webhooksCreate",
      tags: ["webhooks"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateWebhookEndpointBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CreateWebhookEndpointResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:read",
      },
    },
    schema: {
      operationId: "webhooksList",
      tags: ["webhooks"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListWebhookEndpointsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: WebhookEndpointListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:read",
      },
    },
    schema: {
      operationId: "webhooksGet",
      tags: ["webhooks"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WebhookEndpointParamsSchema,
      response: { ...authenticatedErrorResponses, 200: WebhookEndpointResponseSchema },
    },
  },
  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:write",
      },
    },
    schema: {
      operationId: "webhooksUpdate",
      tags: ["webhooks"],
      summary: "Update",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: WebhookEndpointParamsSchema,
      body: UpdateWebhookEndpointBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: WebhookEndpointResponseSchema,
      },
    },
  },
  remove: {
    method: "DELETE",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:write",
      },
    },
    schema: {
      operationId: "webhooksRemove",
      tags: ["webhooks"],
      summary: "Remove",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: WebhookEndpointParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: DeletedResponseSchema,
      },
    },
  },
  rotateSecret: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId/rotate-secret",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:write",
      },
    },
    schema: {
      operationId: "webhooksRotateSecret",
      tags: ["webhooks"],
      summary: "Rotate secret",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: WebhookEndpointParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: RotateWebhookSecretResponseSchema,
      },
    },
  },
  deliveries: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId/deliveries",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:read",
      },
    },
    schema: {
      operationId: "webhooksDeliveries",
      tags: ["webhooks"],
      summary: "Deliveries",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WebhookEndpointParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: WebhookDeliveryListResponseSchema },
    },
  },
  delivery: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId/deliveries/:deliveryId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:read",
      },
    },
    schema: {
      operationId: "webhooksDelivery",
      tags: ["webhooks"],
      summary: "Delivery",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WebhookDeliveryParamsSchema,
      response: { ...authenticatedErrorResponses, 200: WebhookDeliveryResponseSchema },
    },
  },
  retry: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/webhook-endpoints/:endpointId/deliveries/:deliveryId/retry",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "webhooks:write",
      },
    },
    schema: {
      operationId: "webhooksRetry",
      tags: ["webhooks"],
      summary: "Retry",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: WebhookDeliveryParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        202: AcknowledgedResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
