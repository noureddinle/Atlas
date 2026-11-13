import {
  type MerchantModeParams,
  type MerchantParams,
  merchantsContract,
} from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type MerchantListQuery = RouteQuery<typeof merchantsContract.list>;
export type CreateMerchantInput = RouteBody<typeof merchantsContract.create>;
export type UpdateMerchantProfileInput = RouteBody<typeof merchantsContract.updateProfile>;
export type UpdateMerchantDraftInput = RouteBody<typeof merchantsContract.updateDraft>;

/** Merchants the signed-in user belongs to, with their role. */
export function listMerchants(
  client: ApiClient,
  auth: AuthCredential,
  query: MerchantListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(merchantsContract.list, { auth, query, ...options });
}

export function getMerchant(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  options: RequestOptions = {},
) {
  return client.request(merchantsContract.get, { auth, params: target, ...options });
}

export function createMerchant(
  client: ApiClient,
  auth: AuthCredential,
  body: CreateMerchantInput,
  idempotencyKey: string,
) {
  return client.request(merchantsContract.create, { auth, body, idempotencyKey });
}

export function updateMerchantProfile(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  body: UpdateMerchantProfileInput,
  idempotencyKey: string,
) {
  return client.request(merchantsContract.updateProfile, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateMerchantDraft(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  body: UpdateMerchantDraftInput,
  idempotencyKey: string,
) {
  return client.request(merchantsContract.updateDraft, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export type UpdateMerchantTaxSettingsInput =
  RouteBody<typeof merchantsContract.updateTaxSettings>;

export function getMerchantTaxSettings(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  options: RequestOptions = {},
) {
  return client.request(merchantsContract.getTaxSettings, {
    auth,
    params: target,
    ...options,
  });
}

export function updateMerchantTaxSettings(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: UpdateMerchantTaxSettingsInput,
  idempotencyKey: string,
) {
  return client.request(merchantsContract.updateTaxSettings, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}