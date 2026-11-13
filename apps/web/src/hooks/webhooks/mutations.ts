import type {
  AcknowledgedResponse,
  CreateWebhookEndpointResponse,
  DeletedResponse,
  RotateWebhookSecretResponse,
  WebhookEndpointResponse,
} from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateWebhookEndpointInput,
  createWebhookEndpoint,
  removeWebhookEndpoint,
  retryWebhookDelivery,
  rotateWebhookSecret,
  type UpdateWebhookEndpointInput,
  updateWebhookEndpoint,
} from "../../api/webhooks.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { webhookKeys } from "./keys.js";

export interface WebhookEndpointRef {
  readonly endpointId: string;
}

export interface WebhookEndpointChange<TBody> extends WebhookEndpointRef {
  readonly body: TBody;
}

export interface WebhookDeliveryRef extends WebhookEndpointRef {
  readonly deliveryId: string;
}

function invalidateEndpointLists(queryClient: QueryClient, scope: MerchantModeScope) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: webhookKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: webhookKeys.infiniteLists(scope) }),
  ]);
}

/** Caches only the `{ endpoint }` projection, which matches the detail read exactly. */
function storeEndpoint(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  data: WebhookEndpointResponse,
) {
  queryClient.setQueryData(webhookKeys.detail(scope, data.endpoint.id), {
    endpoint: data.endpoint,
  });
  return invalidateEndpointLists(queryClient, scope);
}

/** The result carries the signing secret for one-time display; it never enters the query cache. */
export function useCreateWebhookEndpoint(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    CreateWebhookEndpointInput,
    CreateWebhookEndpointResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createWebhookEndpoint(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: ({ endpoint }, { scope }) => storeEndpoint(queryClient, scope, { endpoint }),
    sensitive: true,
  });
}

export function useUpdateWebhookEndpoint(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    WebhookEndpointChange<UpdateWebhookEndpointInput>,
    WebhookEndpointResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateWebhookEndpoint(
        context.client,
        credentialFor(context, scope),
        scope,
        input.endpointId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeEndpoint(queryClient, scope, data),
  });
}

/** Drops the endpoint and its deliveries from the cache once the server confirms deletion. */
export function useRemoveWebhookEndpoint(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, WebhookEndpointRef, DeletedResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      removeWebhookEndpoint(
        context.client,
        credentialFor(context, scope),
        scope,
        input.endpointId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) => {
      queryClient.removeQueries({ queryKey: webhookKeys.endpoint(scope, input.endpointId) });
      return invalidateEndpointLists(queryClient, scope);
    },
  });
}

/** The result carries the new signing secret for one-time display; nothing secret is cached. */
export function useRotateWebhookSecret(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, WebhookEndpointRef, RotateWebhookSecretResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      rotateWebhookSecret(
        context.client,
        credentialFor(context, scope),
        scope,
        input.endpointId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) =>
      queryClient.invalidateQueries({ queryKey: webhookKeys.detail(scope, input.endpointId) }),
    sensitive: true,
  });
}

/** Accepted (202) only queues a new attempt; delivery state is refetched, never assumed. */
export function useRetryWebhookDelivery(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, WebhookDeliveryRef, AcknowledgedResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      retryWebhookDelivery(
        context.client,
        credentialFor(context, scope),
        scope,
        input.endpointId,
        input.deliveryId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) =>
      queryClient.invalidateQueries({ queryKey: webhookKeys.deliveries(scope, input.endpointId) }),
  });
}
