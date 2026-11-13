import { type MerchantModeParams, walletsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteQuery } from "./client.js";

export type WalletListQuery = RouteQuery<typeof walletsContract.list>;

export function listWallets(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: WalletListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(walletsContract.list, { auth, params: target, query, ...options });
}

export function getWallet(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  walletId: string,
  options: RequestOptions = {},
) {
  return client.request(walletsContract.get, {
    auth,
    params: { ...target, walletId },
    ...options,
  });
}

export function getWalletBalance(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  walletId: string,
  options: RequestOptions = {},
) {
  return client.request(walletsContract.balance, {
    auth,
    params: { ...target, walletId },
    ...options,
  });
}

export function getWalletLimits(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  walletId: string,
  options: RequestOptions = {},
) {
  return client.request(walletsContract.limits, {
    auth,
    params: { ...target, walletId },
    ...options,
  });
}
