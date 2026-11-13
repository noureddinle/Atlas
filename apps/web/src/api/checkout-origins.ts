import { checkoutOriginsContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type CheckoutOriginListQuery = RouteQuery<typeof checkoutOriginsContract.list>;
export type CreateCheckoutOriginInput = RouteBody<typeof checkoutOriginsContract.create>;
export type UpdateCheckoutOriginInput = RouteBody<typeof checkoutOriginsContract.update>;

export function listCheckoutOrigins(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: CheckoutOriginListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(checkoutOriginsContract.list, {
    auth,
    params: target,
    query,
    ...options,
  });
}

export function getCheckoutOrigin(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  checkoutOriginId: string,
  options: RequestOptions = {},
) {
  return client.request(checkoutOriginsContract.get, {
    auth,
    params: { ...target, checkoutOriginId },
    ...options,
  });
}

export function createCheckoutOrigin(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateCheckoutOriginInput,
  idempotencyKey: string,
) {
  return client.request(checkoutOriginsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateCheckoutOrigin(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  checkoutOriginId: string,
  body: UpdateCheckoutOriginInput,
  idempotencyKey: string,
) {
  return client.request(checkoutOriginsContract.update, {
    auth,
    params: { ...target, checkoutOriginId },
    body,
    idempotencyKey,
  });
}
