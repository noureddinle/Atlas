import { customersContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type CustomerListQuery = RouteQuery<typeof customersContract.list>;
export type CustomerPaymentListQuery = RouteQuery<typeof customersContract.payments>;
export type CreateCustomerInput = RouteBody<typeof customersContract.create>;
export type UpdateCustomerInput = RouteBody<typeof customersContract.update>;

export function listCustomers(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: CustomerListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(customersContract.list, { auth, params: target, query, ...options });
}

/** Authorized detail projection (`CustomerDetails`), richer than list and write responses. */
export function getCustomer(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  customerId: string,
  options: RequestOptions = {},
) {
  return client.request(customersContract.get, {
    auth,
    params: { ...target, customerId },
    ...options,
  });
}

export function listCustomerPayments(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  customerId: string,
  query: CustomerPaymentListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(customersContract.payments, {
    auth,
    params: { ...target, customerId },
    query,
    ...options,
  });
}

export function createCustomer(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateCustomerInput,
  idempotencyKey: string,
) {
  return client.request(customersContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateCustomer(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  customerId: string,
  body: UpdateCustomerInput,
  idempotencyKey: string,
) {
  return client.request(customersContract.update, {
    auth,
    params: { ...target, customerId },
    body,
    idempotencyKey,
  });
}

export function anonymizeCustomer(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  customerId: string,
  idempotencyKey: string,
) {
  return client.request(customersContract.anonymize, {
    auth,
    params: { ...target, customerId },
    body: {},
    idempotencyKey,
  });
}
