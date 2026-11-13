import { type MerchantModeParams, plansContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type PlanListQuery = RouteQuery<typeof plansContract.list>;
export type CreatePlanInput = RouteBody<typeof plansContract.create>;
export type UpdatePlanInput = RouteBody<typeof plansContract.update>;
export type ChangePlanStatusInput = RouteBody<typeof plansContract.changeStatus>;

export function listPlans(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  query: PlanListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(plansContract.list, {
    auth,
    params: { ...target, productId },
    query,
    ...options,
  });
}

export function getPlan(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  planId: string,
  options: RequestOptions = {},
) {
  return client.request(plansContract.get, {
    auth,
    params: { ...target, productId, planId },
    ...options,
  });
}

export function createPlan(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  body: CreatePlanInput,
  idempotencyKey: string,
) {
  return client.request(plansContract.create, {
    auth,
    params: { ...target, productId },
    body,
    idempotencyKey,
  });
}

export function updatePlan(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  planId: string,
  body: UpdatePlanInput,
  idempotencyKey: string,
) {
  return client.request(plansContract.update, {
    auth,
    params: { ...target, productId, planId },
    body,
    idempotencyKey,
  });
}

export function changePlanStatus(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  productId: string,
  planId: string,
  body: ChangePlanStatusInput,
  idempotencyKey: string,
) {
  return client.request(plansContract.changeStatus, {
    auth,
    params: { ...target, productId, planId },
    body,
    idempotencyKey,
  });
}
