import { type MerchantModeParams, paymentLinksContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type PaymentLinkListQuery = RouteQuery<typeof paymentLinksContract.list>;
export type CreatePaymentLinkInput = RouteBody<typeof paymentLinksContract.create>;
export type UpdatePaymentLinkInput = RouteBody<typeof paymentLinksContract.update>;
export type OpenPaymentLinkInput = RouteBody<typeof paymentLinksContract.openCheckout>;

export function listPaymentLinks(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: PaymentLinkListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(paymentLinksContract.list, { auth, params: target, query, ...options });
}

export function getPaymentLink(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  paymentLinkId: string,
  options: RequestOptions = {},
) {
  return client.request(paymentLinksContract.get, {
    auth,
    params: { ...target, paymentLinkId },
    ...options,
  });
}

export function createPaymentLink(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreatePaymentLinkInput,
  idempotencyKey: string,
) {
  return client.request(paymentLinksContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updatePaymentLink(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  paymentLinkId: string,
  body: UpdatePaymentLinkInput,
  idempotencyKey: string,
) {
  return client.request(paymentLinksContract.update, {
    auth,
    params: { ...target, paymentLinkId },
    body,
    idempotencyKey,
  });
}

/** Public, unauthenticated read of a payment link by its slug. */
export function getPublicPaymentLink(
  client: ApiClient,
  slug: string,
  options: RequestOptions = {},
) {
  return client.request(paymentLinksContract.publicGet, { params: { slug }, ...options });
}

/** Public: opens a checkout for the link and returns its one-time capability URL. */
export function openPaymentLinkCheckout(
  client: ApiClient,
  slug: string,
  body: OpenPaymentLinkInput,
  idempotencyKey: string,
) {
  return client.request(paymentLinksContract.openCheckout, {
    params: { slug },
    body,
    idempotencyKey,
  });
}
