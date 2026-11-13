import { usersContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody } from "./client.js";

export type UpdateCurrentUserInput = RouteBody<typeof usersContract.updateProfile>;

export function getCurrentUser(
  client: ApiClient,
  auth: AuthCredential,
  options: RequestOptions = {},
) {
  return client.request(usersContract.current, { auth, ...options });
}

export function updateCurrentUser(
  client: ApiClient,
  auth: AuthCredential,
  body: UpdateCurrentUserInput,
  idempotencyKey: string,
) {
  return client.request(usersContract.updateProfile, { auth, body, idempotencyKey });
}
