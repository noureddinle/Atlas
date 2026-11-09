import {
  type AcknowledgedResponse,
  type AuthenticatedMutationHeaders,
  type CreateWebhookEndpointBody,
  type CreateWebhookEndpointResponse,
  type DeletedResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListWebhookEndpointsQuery,
  type MerchantModeParams,
  type PaginationQuery,
  type RotateWebhookSecretResponse,
  type UpdateWebhookEndpointBody,
  type WebhookDeliveryListResponse,
  type WebhookDeliveryParams,
  type WebhookDeliveryResponse,
  type WebhookEndpointListResponse,
  type WebhookEndpointParams,
  type WebhookEndpointResponse,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { WebhooksService } from "./service.js";

export function createWebhooksHandlers(service: WebhooksService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateWebhookEndpointBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<CreateWebhookEndpointResponse> {
    reply.header("Cache-Control", "no-store");
    const result = await service.create(
      request.auth ?? null,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return result;
  }
  async function list(
    request: FastifyRequest<{ Params: MerchantModeParams; Querystring: ListWebhookEndpointsQuery }>,
    reply: FastifyReply,
  ): Promise<WebhookEndpointListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }
  async function get(
    request: FastifyRequest<{ Params: WebhookEndpointParams }>,
    reply: FastifyReply,
  ): Promise<WebhookEndpointResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.endpointId);
  }
  async function update(
    request: FastifyRequest<{
      Params: WebhookEndpointParams;
      Body: UpdateWebhookEndpointBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<WebhookEndpointResponse> {
    reply.header("Cache-Control", "no-store");
    return service.update(
      request.auth ?? null,
      request.params.endpointId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  async function remove(
    request: FastifyRequest<{
      Params: WebhookEndpointParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<DeletedResponse> {
    reply.header("Cache-Control", "no-store");
    return service.remove(
      request.auth ?? null,
      request.params.endpointId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  async function rotateSecret(
    request: FastifyRequest<{
      Params: WebhookEndpointParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<RotateWebhookSecretResponse> {
    reply.header("Cache-Control", "no-store");
    return service.rotateSecret(
      request.auth ?? null,
      request.params.endpointId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }
  async function deliveries(
    request: FastifyRequest<{ Params: WebhookEndpointParams; Querystring: PaginationQuery }>,
    reply: FastifyReply,
  ): Promise<WebhookDeliveryListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.deliveries(request.auth ?? null, request.params.endpointId, request.query);
  }
  async function delivery(
    request: FastifyRequest<{ Params: WebhookDeliveryParams }>,
    reply: FastifyReply,
  ): Promise<WebhookDeliveryResponse> {
    reply.header("Cache-Control", "no-store");
    return service.delivery(
      request.auth ?? null,
      request.params.endpointId,
      request.params.deliveryId,
    );
  }
  async function retry(
    request: FastifyRequest<{
      Params: WebhookDeliveryParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AcknowledgedResponse> {
    reply.header("Cache-Control", "no-store");
    const result = await service.retry(
      request.auth ?? null,
      request.params.endpointId,
      request.params.deliveryId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(202);
    return result;
  }
  return { create, list, get, update, remove, rotateSecret, deliveries, delivery, retry };
}
export type WebhooksHandlers = ReturnType<typeof createWebhooksHandlers>;
