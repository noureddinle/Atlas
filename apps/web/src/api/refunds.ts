import { type MerchantModeParams, refundsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type RefundListQuery = RouteQuery<typeof refundsContract.list>;
export type RequestRefundInput = RouteBody<typeof refundsContract.request>;

export function listRefunds(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: RefundListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(refundsContract.list, { auth, params: target, query, ...options });
}

export function getRefund(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  refundId: string,
  options: RequestOptions = {},
) {
  return client.request(refundsContract.get, {
    auth,
    params: { ...target, refundId },
    ...options,
  });
}

/** Requests a refund; the returned status is pending until the partner confirms it. */
export function requestRefund(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: RequestRefundInput,
  idempotencyKey: string,
) {
  return client.request(refundsContract.request, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function cancelRefund(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  refundId: string,
  idempotencyKey: string,
) {
  return client.request(refundsContract.cancel, {
    auth,
    params: { ...target, refundId },
    body: {},
    idempotencyKey,
  });
}
