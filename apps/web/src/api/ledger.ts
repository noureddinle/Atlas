import { ledgerContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteQuery } from "./client.js";

export type LedgerTransactionListQuery = RouteQuery<typeof ledgerContract.list>;
export type WalletEntryListQuery = RouteQuery<typeof ledgerContract.walletEntries>;

export function listLedgerTransactions(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: LedgerTransactionListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(ledgerContract.list, { auth, params: target, query, ...options });
}

export function getLedgerTransaction(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  transactionId: string,
  options: RequestOptions = {},
) {
  return client.request(ledgerContract.get, {
    auth,
    params: { ...target, transactionId },
    ...options,
  });
}

export function listWalletEntries(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  walletId: string,
  query: WalletEntryListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(ledgerContract.walletEntries, {
    auth,
    params: { ...target, walletId },
    query,
    ...options,
  });
}
