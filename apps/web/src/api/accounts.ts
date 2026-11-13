import {
  accountsContract,
  accountVerificationsContract,
  type MerchantModeParams,
  type MerchantParams,
} from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type AccountListQuery = RouteQuery<typeof accountsContract.list>;
export type CreateAccountInput = RouteBody<typeof accountsContract.create>;
export type AccountVerificationListQuery = RouteQuery<typeof accountVerificationsContract.list>;
export type StartAccountVerificationInput = RouteBody<typeof accountVerificationsContract.start>;

export function listAccounts(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  query: AccountListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(accountsContract.list, { auth, params: target, query, ...options });
}

export function getAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  accountId: string,
  options: RequestOptions = {},
) {
  return client.request(accountsContract.get, {
    auth,
    params: { ...target, accountId },
    ...options,
  });
}

/** The typed RIB is encrypted by the API and only its last four digits are returned. */
export function createAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  body: CreateAccountInput,
  idempotencyKey: string,
) {
  return client.request(accountsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function setDefaultAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  accountId: string,
  idempotencyKey: string,
) {
  return client.request(accountsContract.setDefault, {
    auth,
    params: { ...target, accountId },
    body: {},
    idempotencyKey,
  });
}

export function disableAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  accountId: string,
  idempotencyKey: string,
) {
  return client.request(accountsContract.disable, {
    auth,
    params: { ...target, accountId },
    body: {},
    idempotencyKey,
  });
}

export function listAccountVerifications(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  accountId: string,
  query: AccountVerificationListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(accountVerificationsContract.list, {
    auth,
    params: { ...target, accountId },
    query,
    ...options,
  });
}

export function getAccountVerification(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  accountId: string,
  verificationId: string,
  options: RequestOptions = {},
) {
  return client.request(accountVerificationsContract.get, {
    auth,
    params: { ...target, accountId, verificationId },
    ...options,
  });
}

/** Starts the partner's bank ownership check. Results arrive from the partner, not the browser. */
export function startAccountVerification(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  accountId: string,
  body: StartAccountVerificationInput,
  idempotencyKey: string,
) {
  return client.request(accountVerificationsContract.start, {
    auth,
    params: { ...target, accountId },
    body,
    idempotencyKey,
  });
}
