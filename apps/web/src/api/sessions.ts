import { sessionsContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteQuery } from "./client.js";

export type UserSessionListQuery = RouteQuery<typeof sessionsContract.list>;

/** The signed-in user's sessions. */
export function listUserSessions(
  client: ApiClient,
  auth: AuthCredential,
  query: UserSessionListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(sessionsContract.list, { auth, query, ...options });
}

export function revokeUserSession(
  client: ApiClient,
  auth: AuthCredential,
  sessionId: string,
  idempotencyKey: string,
) {
  return client.request(sessionsContract.revoke, {
    auth,
    params: { sessionId },
    body: {},
    idempotencyKey,
  });
}
