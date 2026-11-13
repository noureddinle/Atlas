import { checkoutContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type CheckoutSessionListQuery = RouteQuery<typeof checkoutContract.list>;
export type CreateCheckoutSessionInput = RouteBody<typeof checkoutContract.create>;
export type PayCheckoutInput = RouteBody<typeof checkoutContract.pay>;

export function listCheckoutSessions(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: CheckoutSessionListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(checkoutContract.list, { auth, params: target, query, ...options });
}

export function getCheckoutSession(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  checkoutSessionId: string,
  options: RequestOptions = {},
) {
  return client.request(checkoutContract.get, {
    auth,
    params: { ...target, checkoutSessionId },
    ...options,
  });
}

/** The returned `url` embeds the checkout capability token; treat it as a secret. */
export function createCheckoutSession(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateCheckoutSessionInput,
  idempotencyKey: string,
) {
  return client.request(checkoutContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function expireCheckoutSession(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  checkoutSessionId: string,
  idempotencyKey: string,
) {
  return client.request(checkoutContract.expire, {
    auth,
    params: { ...target, checkoutSessionId },
    body: {},
    idempotencyKey,
  });
}

/** Public checkout read, authorized by the capability token in the path. */
export function getPublicCheckout(
  client: ApiClient,
  checkoutToken: string,
  options: RequestOptions = {},
) {
  return client.request(checkoutContract.publicGet, { params: { checkoutToken }, ...options });
}

/**
 * Public: starts payment and returns the hosted-page redirect. Card entry
 * happens on the partner's page; this response does not mean the payment succeeded.
 */
export function payCheckout(
  client: ApiClient,
  checkoutToken: string,
  body: PayCheckoutInput,
  idempotencyKey: string,
) {
  return client.request(checkoutContract.pay, {
    params: { checkoutToken },
    body,
    idempotencyKey,
  });
}
