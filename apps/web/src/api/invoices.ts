import { invoicesContract, type MerchantModeParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type InvoiceListQuery = RouteQuery<typeof invoicesContract.list>;
export type InvoicePaymentListQuery = RouteQuery<typeof invoicesContract.payments>;
export type CreateInvoiceInput = RouteBody<typeof invoicesContract.create>;
export type UpdateInvoiceInput = RouteBody<typeof invoicesContract.update>;
export type UpdateInvoiceMetadataInput = RouteBody<typeof invoicesContract.updateMetadata>;
export type ReplaceInvoiceItemsInput = RouteBody<typeof invoicesContract.replaceItems>;

export function listInvoices(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: InvoiceListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(invoicesContract.list, { auth, params: target, query, ...options });
}

/** Authorized detail projection including the decrypted billing snapshot. */
export function getInvoice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  options: RequestOptions = {},
) {
  return client.request(invoicesContract.get, {
    auth,
    params: { ...target, invoiceId },
    ...options,
  });
}

export function listInvoiceItems(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  options: RequestOptions = {},
) {
  return client.request(invoicesContract.items, {
    auth,
    params: { ...target, invoiceId },
    ...options,
  });
}

export function getInvoiceBalance(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  options: RequestOptions = {},
) {
  return client.request(invoicesContract.balance, {
    auth,
    params: { ...target, invoiceId },
    ...options,
  });
}

export function listInvoicePayments(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  query: InvoicePaymentListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(invoicesContract.payments, {
    auth,
    params: { ...target, invoiceId },
    query,
    ...options,
  });
}

export function createInvoice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateInvoiceInput,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

/** Edits a draft. */
export function updateInvoice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  body: UpdateInvoiceInput,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.update, {
    auth,
    params: { ...target, invoiceId },
    body,
    idempotencyKey,
  });
}

export function updateInvoiceMetadata(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  body: UpdateInvoiceMetadataInput,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.updateMetadata, {
    auth,
    params: { ...target, invoiceId },
    body,
    idempotencyKey,
  });
}

/** Whole-line replacement of a draft's items; referenced-price amounts are resolved by the API. */
export function replaceInvoiceItems(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  body: ReplaceInvoiceItemsInput,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.replaceItems, {
    auth,
    params: { ...target, invoiceId },
    body,
    idempotencyKey,
  });
}

/** Issues the invoice and freezes the document. */
export function finalizeInvoice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.finalize, {
    auth,
    params: { ...target, invoiceId },
    body: {},
    idempotencyKey,
  });
}

export function voidInvoice(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.void, {
    auth,
    params: { ...target, invoiceId },
    body: {},
    idempotencyKey,
  });
}

export function markInvoiceUncollectible(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  invoiceId: string,
  idempotencyKey: string,
) {
  return client.request(invoicesContract.markUncollectible, {
    auth,
    params: { ...target, invoiceId },
    body: {},
    idempotencyKey,
  });
}
