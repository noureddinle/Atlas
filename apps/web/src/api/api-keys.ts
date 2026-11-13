import { apiKeysContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type ApiKeyListQuery = RouteQuery<typeof apiKeysContract.list>;
export type CreateApiKeyInput = RouteBody<typeof apiKeysContract.create>;
export type RenameApiKeyInput = RouteBody<typeof apiKeysContract.rename>;
export type RotateApiKeyInput = RouteBody<typeof apiKeysContract.rotate>;

export function listApiKeys(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: ApiKeyListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(apiKeysContract.list, { auth, params: target, query, ...options });
}

export function getApiKey(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  apiKeyId: string,
  options: RequestOptions = {},
) {
  return client.request(apiKeysContract.get, {
    auth,
    params: { ...target, apiKeyId },
    ...options,
  });
}

/** Returns the full secret exactly once; it is never retrievable again. */
export function createApiKey(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateApiKeyInput,
  idempotencyKey: string,
) {
  return client.request(apiKeysContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function renameApiKey(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  apiKeyId: string,
  body: RenameApiKeyInput,
  idempotencyKey: string,
) {
  return client.request(apiKeysContract.rename, {
    auth,
    params: { ...target, apiKeyId },
    body,
    idempotencyKey,
  });
}

export function revokeApiKey(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  apiKeyId: string,
  idempotencyKey: string,
) {
  return client.request(apiKeysContract.revoke, {
    auth,
    params: { ...target, apiKeyId },
    body: {},
    idempotencyKey,
  });
}

/** Issues a replacement key; its secret is returned exactly once. */
export function rotateApiKey(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  apiKeyId: string,
  body: RotateApiKeyInput,
  idempotencyKey: string,
) {
  return client.request(apiKeysContract.rotate, {
    auth,
    params: { ...target, apiKeyId },
    body,
    idempotencyKey,
  });
}
