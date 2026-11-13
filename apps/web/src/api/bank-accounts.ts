import {
  bankAccountsContract,
  bankVerificationsContract,
  type MerchantModeParams,
  type MerchantParams,
} from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type BankAccountListQuery = RouteQuery<typeof bankAccountsContract.list>;
export type CreateBankAccountInput = RouteBody<typeof bankAccountsContract.create>;
export type BankVerificationListQuery = RouteQuery<typeof bankVerificationsContract.list>;
export type StartBankVerificationInput = RouteBody<typeof bankVerificationsContract.start>;

export function listBankAccounts(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  query: BankAccountListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(bankAccountsContract.list, { auth, params: target, query, ...options });
}

export function getBankAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  bankAccountId: string,
  options: RequestOptions = {},
) {
  return client.request(bankAccountsContract.get, {
    auth,
    params: { ...target, bankAccountId },
    ...options,
  });
}

/** The typed RIB is encrypted by the API and only its last four digits are returned. */
export function createBankAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  body: CreateBankAccountInput,
  idempotencyKey: string,
) {
  return client.request(bankAccountsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

export function setDefaultBankAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  bankAccountId: string,
  idempotencyKey: string,
) {
  return client.request(bankAccountsContract.setDefault, {
    auth,
    params: { ...target, bankAccountId },
    body: {},
    idempotencyKey,
  });
}

export function disableBankAccount(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  bankAccountId: string,
  idempotencyKey: string,
) {
  return client.request(bankAccountsContract.disable, {
    auth,
    params: { ...target, bankAccountId },
    body: {},
    idempotencyKey,
  });
}

export function listBankVerifications(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  bankAccountId: string,
  query: BankVerificationListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(bankVerificationsContract.list, {
    auth,
    params: { ...target, bankAccountId },
    query,
    ...options,
  });
}

export function getBankVerification(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  bankAccountId: string,
  verificationId: string,
  options: RequestOptions = {},
) {
  return client.request(bankVerificationsContract.get, {
    auth,
    params: { ...target, bankAccountId, verificationId },
    ...options,
  });
}

/** Starts the partner's bank ownership check. Results arrive from the partner, not the browser. */
export function startBankVerification(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  bankAccountId: string,
  body: StartBankVerificationInput,
  idempotencyKey: string,
) {
  return client.request(bankVerificationsContract.start, {
    auth,
    params: { ...target, bankAccountId },
    body,
    idempotencyKey,
  });
}
