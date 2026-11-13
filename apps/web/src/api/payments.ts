import { type MerchantModeParams, paymentsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type PaymentListQuery = RouteQuery<typeof paymentsContract.list>;
export type PaymentEventListQuery = RouteQuery<typeof paymentsContract.events>;
export type CreatePaymentInput = RouteBody<typeof paymentsContract.create>;

export function listPayments(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: PaymentListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(paymentsContract.list, { auth, params: target, query, ...options });
}

export function getPayment(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  paymentId: string,
  options: RequestOptions = {},
) {
  return client.request(paymentsContract.get, {
    auth,
    params: { ...target, paymentId },
    ...options,
  });
}

export function listPaymentEvents(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  paymentId: string,
  query: PaymentEventListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(paymentsContract.events, {
    auth,
    params: { ...target, paymentId },
    query,
    ...options,
  });
}

/** Creates a payment request. The outcome is decided by the partner, never by this client. */
export function createPayment(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreatePaymentInput,
  idempotencyKey: string,
) {
  return client.request(paymentsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}
