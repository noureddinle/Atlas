import { type MerchantModeParams, payoutsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type PayoutQuoteQuery = RouteQuery<typeof payoutsContract.quote>;
export type PayoutListQuery = RouteQuery<typeof payoutsContract.list>;
export type RequestPayoutInput = RouteBody<typeof payoutsContract.request>;

/** Server-computed fee quote. Amounts stay decimal centime strings end to end. */
export function getPayoutQuote(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: PayoutQuoteQuery,
  options: RequestOptions = {},
) {
  return client.request(payoutsContract.quote, { auth, params: target, query, ...options });
}

export function listPayouts(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: PayoutListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(payoutsContract.list, { auth, params: target, query, ...options });
}

export function getPayout(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  payoutId: string,
  options: RequestOptions = {},
) {
  return client.request(payoutsContract.get, {
    auth,
    params: { ...target, payoutId },
    ...options,
  });
}

/** Requests a payout; `expectedFeeMinor` from a quote is passed through unchanged. */
export function requestPayout(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: RequestPayoutInput,
  idempotencyKey: string,
) {
  return client.request(payoutsContract.request, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function cancelPayout(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  payoutId: string,
  idempotencyKey: string,
) {
  return client.request(payoutsContract.cancel, {
    auth,
    params: { ...target, payoutId },
    body: {},
    idempotencyKey,
  });
}
