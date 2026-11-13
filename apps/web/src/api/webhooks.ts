import { type MerchantModeParams, webhooksContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type WebhookEndpointListQuery = RouteQuery<typeof webhooksContract.list>;
export type WebhookDeliveryListQuery = RouteQuery<typeof webhooksContract.deliveries>;
export type CreateWebhookEndpointInput = RouteBody<typeof webhooksContract.create>;
export type UpdateWebhookEndpointInput = RouteBody<typeof webhooksContract.update>;

export function listWebhookEndpoints(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: WebhookEndpointListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(webhooksContract.list, { auth, params: target, query, ...options });
}

export function getWebhookEndpoint(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  options: RequestOptions = {},
) {
  return client.request(webhooksContract.get, {
    auth,
    params: { ...target, endpointId },
    ...options,
  });
}

/** Returns the signing secret exactly once. */
export function createWebhookEndpoint(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateWebhookEndpointInput,
  idempotencyKey: string,
) {
  return client.request(webhooksContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateWebhookEndpoint(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  body: UpdateWebhookEndpointInput,
  idempotencyKey: string,
) {
  return client.request(webhooksContract.update, {
    auth,
    params: { ...target, endpointId },
    body,
    idempotencyKey,
  });
}

export function removeWebhookEndpoint(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  idempotencyKey: string,
) {
  return client.request(webhooksContract.remove, {
    auth,
    params: { ...target, endpointId },
    body: {},
    idempotencyKey,
  });
}

/** Returns the new signing secret exactly once. */
export function rotateWebhookSecret(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  idempotencyKey: string,
) {
  return client.request(webhooksContract.rotateSecret, {
    auth,
    params: { ...target, endpointId },
    body: {},
    idempotencyKey,
  });
}

export function listWebhookDeliveries(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  query: WebhookDeliveryListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(webhooksContract.deliveries, {
    auth,
    params: { ...target, endpointId },
    query,
    ...options,
  });
}

export function getWebhookDelivery(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  deliveryId: string,
  options: RequestOptions = {},
) {
  return client.request(webhooksContract.delivery, {
    auth,
    params: { ...target, endpointId, deliveryId },
    ...options,
  });
}

/** Queues another delivery attempt (202); the outcome arrives through the deliveries list. */
export function retryWebhookDelivery(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  endpointId: string,
  deliveryId: string,
  idempotencyKey: string,
) {
  return client.request(webhooksContract.retry, {
    auth,
    params: { ...target, endpointId, deliveryId },
    body: {},
    idempotencyKey,
  });
}
