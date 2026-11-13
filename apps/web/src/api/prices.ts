import { type MerchantModeParams, pricesContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type PriceListQuery = RouteQuery<typeof pricesContract.list>;
export type CreatePriceInput = RouteBody<typeof pricesContract.create>;
export type UpdatePriceInput = RouteBody<typeof pricesContract.update>;
export type ChangePriceStatusInput = RouteBody<typeof pricesContract.changeStatus>;

export function listPrices(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  query: PriceListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(pricesContract.list, {
    auth,
    params: { ...target, productId },
    query,
    ...options,
  });
}

export function getPrice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  priceId: string,
  options: RequestOptions = {},
) {
  return client.request(pricesContract.get, {
    auth,
    params: { ...target, productId, priceId },
    ...options,
  });
}

export function createPrice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  body: CreatePriceInput,
  idempotencyKey: string,
) {
  return client.request(pricesContract.create, {
    auth,
    params: { ...target, productId },
    body,
    idempotencyKey,
  });
}

export function updatePrice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  priceId: string,
  body: UpdatePriceInput,
  idempotencyKey: string,
) {
  return client.request(pricesContract.update, {
    auth,
    params: { ...target, productId, priceId },
    body,
    idempotencyKey,
  });
}

export function changePriceStatus(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  priceId: string,
  body: ChangePriceStatusInput,
  idempotencyKey: string,
) {
  return client.request(pricesContract.changeStatus, {
    auth,
    params: { ...target, productId, priceId },
    body,
    idempotencyKey,
  });
}
