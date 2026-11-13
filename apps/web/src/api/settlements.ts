import { type MerchantModeParams, settlementsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteQuery } from "./client.js";

export type SettlementListQuery = RouteQuery<typeof settlementsContract.list>;
export type SettlementLineListQuery = RouteQuery<typeof settlementsContract.lines>;

export function listSettlements(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: SettlementListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(settlementsContract.list, { auth, params: target, query, ...options });
}

export function getSettlement(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  settlementId: string,
  options: RequestOptions = {},
) {
  return client.request(settlementsContract.get, {
    auth,
    params: { ...target, settlementId },
    ...options,
  });
}

export function listSettlementLines(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  settlementId: string,
  query: SettlementLineListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(settlementsContract.lines, {
    auth,
    params: { ...target, settlementId },
    query,
    ...options,
  });
}
