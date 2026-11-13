import { type MerchantModeParams, taxRatesContract } from "@software/contract";
import type {
  ApiClient,
  AuthCredential,
  RequestOptions,
  RouteBody,
  RouteQuery,
} from "./client.js";

export type TaxRateListQuery = RouteQuery<typeof taxRatesContract.list>;
export type CreateTaxRateInput = RouteBody<typeof taxRatesContract.create>;
export type UpdateTaxRateInput = RouteBody<typeof taxRatesContract.update>;

export function listTaxRates(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: TaxRateListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(taxRatesContract.list, {
    auth,
    params: target,
    query,
    ...options,
  });
}

export function getTaxRate(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  taxRateId: string,
  options: RequestOptions = {},
) {
  return client.request(taxRatesContract.get, {
    auth,
    params: { ...target, taxRateId },
    ...options,
  });
}

export function createTaxRate(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateTaxRateInput,
  idempotencyKey: string,
) {
  return client.request(taxRatesContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function updateTaxRate(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  taxRateId: string,
  body: UpdateTaxRateInput,
  idempotencyKey: string,
) {
  return client.request(taxRatesContract.update, {
    auth,
    params: { ...target, taxRateId },
    body,
    idempotencyKey,
  });
}