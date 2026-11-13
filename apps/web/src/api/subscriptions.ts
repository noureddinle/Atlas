import { type MerchantModeParams, subscriptionsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type SubscriptionListQuery = RouteQuery<typeof subscriptionsContract.list>;
export type CreateSubscriptionInput = RouteBody<typeof subscriptionsContract.create>;
export type UpdateSubscriptionInput = RouteBody<typeof subscriptionsContract.update>;
export type SetSubscriptionCancellationInput = RouteBody<
  typeof subscriptionsContract.setCancellation
>;

export function listSubscriptions(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  query: SubscriptionListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(subscriptionsContract.list, { auth, params: target, query, ...options });
}

export function getSubscription(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  subscriptionId: string,
  options: RequestOptions = {},
) {
  return client.request(subscriptionsContract.get, {
    auth,
    params: { ...target, subscriptionId },
    ...options,
  });
}

/** Starts pending; the service derives periods and the invoice schedule from the price. */
export function createSubscription(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateSubscriptionInput,
  idempotencyKey: string,
) {
  return client.request(subscriptionsContract.create, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

/** Replaces technical metadata only. */
export function updateSubscription(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  subscriptionId: string,
  body: UpdateSubscriptionInput,
  idempotencyKey: string,
) {
  return client.request(subscriptionsContract.update, {
    auth,
    params: { ...target, subscriptionId },
    body,
    idempotencyKey,
  });
}

/** Cancels immediately. */
export function cancelSubscription(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  subscriptionId: string,
  idempotencyKey: string,
) {
  return client.request(subscriptionsContract.cancel, {
    auth,
    params: { ...target, subscriptionId },
    body: {},
    idempotencyKey,
  });
}

/** Sets or clears end-of-period cancellation. */
export function setSubscriptionCancellation(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  subscriptionId: string,
  body: SetSubscriptionCancellationInput,
  idempotencyKey: string,
) {
  return client.request(subscriptionsContract.setCancellation, {
    auth,
    params: { ...target, subscriptionId },
    body,
    idempotencyKey,
  });
}
