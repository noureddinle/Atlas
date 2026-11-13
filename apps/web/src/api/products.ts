import { type MerchantModeParams, productsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type ProductListQuery = RouteQuery<typeof productsContract.list>;
export type CreateProductInput = RouteBody<typeof productsContract.create>;
export type UpdateProductInput = RouteBody<typeof productsContract.update>;
export type ChangeProductStatusInput = RouteBody<typeof productsContract.changeStatus>;

export function listProducts(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: ProductListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(productsContract.list, { auth, params: target, query, ...options });
}

export function getProduct(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  options: RequestOptions = {},
) {
  return client.request(productsContract.get, {
    auth,
    params: { ...target, productId },
    ...options,
  });
}

export function createProduct(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateProductInput,
  idempotencyKey: string,
) {
  return client.request(productsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateProduct(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  body: UpdateProductInput,
  idempotencyKey: string,
) {
  return client.request(productsContract.update, {
    auth,
    params: { ...target, productId },
    body,
    idempotencyKey,
  });
}

export function changeProductStatus(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  body: ChangeProductStatusInput,
  idempotencyKey: string,
) {
  return client.request(productsContract.changeStatus, {
    auth,
    params: { ...target, productId },
    body,
    idempotencyKey,
  });
}
