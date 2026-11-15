"use client";

import type { ApiKeyResponse, CreateApiKeyResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateApiKeyInput,
  createApiKey,
  type RenameApiKeyInput,
  type RotateApiKeyInput,
  renameApiKey,
  revokeApiKey,
  rotateApiKey,
} from "../../api/api-keys";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { apiKeyKeys } from "./keys";

export interface ApiKeyRef {
  readonly apiKeyId: string;
}

export interface ApiKeyChange<TBody> extends ApiKeyRef {
  readonly body: TBody;
}

/** Caches only the `{ apiKey }` projection, which matches the detail read exactly. */
function storeApiKey(queryClient: QueryClient, scope: MerchantModeScope, data: ApiKeyResponse) {
  queryClient.setQueryData(apiKeyKeys.detail(scope, data.apiKey.id), { apiKey: data.apiKey });
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: apiKeyKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: apiKeyKeys.infiniteLists(scope) }),
  ]);
}

/** The result carries the secret for one-time display; it never enters the query cache. */
export function useCreateApiKey(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateApiKeyInput, CreateApiKeyResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createApiKey(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: ({ apiKey }, { scope }) => storeApiKey(queryClient, scope, { apiKey }),
    sensitive: true,
  });
}

export function useRenameApiKey(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, ApiKeyChange<RenameApiKeyInput>, ApiKeyResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      renameApiKey(
        context.client,
        credentialFor(context, scope),
        scope,
        input.apiKeyId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeApiKey(queryClient, scope, data),
  });
}

export function useRevokeApiKey(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, ApiKeyRef, ApiKeyResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      revokeApiKey(
        context.client,
        credentialFor(context, scope),
        scope,
        input.apiKeyId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeApiKey(queryClient, scope, data),
  });
}

/**
 * Issues a replacement key. The replacement's secret is returned once; the
 * rotated key's record is refetched rather than guessed.
 */
export function useRotateApiKey(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, ApiKeyChange<RotateApiKeyInput>, CreateApiKeyResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      rotateApiKey(
        context.client,
        credentialFor(context, scope),
        scope,
        input.apiKeyId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: ({ apiKey }, { scope, input }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: apiKeyKeys.detail(scope, input.apiKeyId) }),
        storeApiKey(queryClient, scope, { apiKey }),
      ]),
    sensitive: true,
  });
}
