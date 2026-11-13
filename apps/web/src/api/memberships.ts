import { type MerchantParams, membershipsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody, RouteQuery } from "./client.js";

export type MembershipListQuery = RouteQuery<typeof membershipsContract.list>;
export type AddMemberInput = RouteBody<typeof membershipsContract.add>;
/** Carries `expectedRole` so a concurrent role change is rejected instead of overwritten. */
export type ChangeMemberRoleInput = RouteBody<typeof membershipsContract.changeRole>;
export type RemoveMemberInput = RouteBody<typeof membershipsContract.remove>;

export function listMemberships(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  query: MembershipListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(membershipsContract.list, { auth, params: target, query, ...options });
}

export function getMembership(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  userId: string,
  options: RequestOptions = {},
) {
  return client.request(membershipsContract.get, {
    auth,
    params: { ...target, userId },
    ...options,
  });
}

export function addMember(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  body: AddMemberInput,
  idempotencyKey: string,
) {
  return client.request(membershipsContract.add, { auth, params: target, body, idempotencyKey });
}

export function changeMemberRole(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  userId: string,
  body: ChangeMemberRoleInput,
  idempotencyKey: string,
) {
  return client.request(membershipsContract.changeRole, {
    auth,
    params: { ...target, userId },
    body,
    idempotencyKey,
  });
}

export function removeMember(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  userId: string,
  body: RemoveMemberInput,
  idempotencyKey: string,
) {
  return client.request(membershipsContract.remove, {
    auth,
    params: { ...target, userId },
    body,
    idempotencyKey,
  });
}
