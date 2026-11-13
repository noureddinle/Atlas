import { authContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody } from "./client.js";

export type RegisterInput = RouteBody<typeof authContract.register>;
export type LoginInput = RouteBody<typeof authContract.login>;
export type RequestPasswordResetInput = RouteBody<typeof authContract.requestPasswordReset>;
export type ResetPasswordInput = RouteBody<typeof authContract.resetPassword>;
export type ChangePasswordInput = RouteBody<typeof authContract.changePassword>;
export type VerifyEmailInput = RouteBody<typeof authContract.verifyEmail>;

/** Always acknowledges, whether or not the account exists. */
export function register(client: ApiClient, body: RegisterInput) {
  return client.request(authContract.register, { body });
}

/**
 * Returns either a bearer session (`token`) or an MFA challenge. The caller
 * must hand the token to the session store and never cache it.
 */
export function login(client: ApiClient, body: LoginInput) {
  return client.request(authContract.login, { body });
}

export function getCurrentSession(
  client: ApiClient,
  auth: AuthCredential,
  options: RequestOptions = {},
) {
  return client.request(authContract.current, { auth, ...options });
}

export function logout(client: ApiClient, auth: AuthCredential) {
  return client.request(authContract.logout, { auth, body: {} });
}

export function logoutAll(client: ApiClient, auth: AuthCredential) {
  return client.request(authContract.logoutAll, { auth, body: {} });
}

export function requestPasswordReset(client: ApiClient, body: RequestPasswordResetInput) {
  return client.request(authContract.requestPasswordReset, { body });
}

export function resetPassword(client: ApiClient, body: ResetPasswordInput) {
  return client.request(authContract.resetPassword, { body });
}

/**
 * A wrong current password also answers 401, so this request never reports
 * the credential as expired; the caller re-checks the session instead.
 * Success revokes every session of the user, including this one.
 */
export function changePassword(client: ApiClient, auth: AuthCredential, body: ChangePasswordInput) {
  return client.request(authContract.changePassword, {
    auth,
    body,
    expireOnUnauthorized: false,
  });
}

export function requestEmailVerification(client: ApiClient, auth: AuthCredential) {
  return client.request(authContract.requestEmailVerification, { auth, body: {} });
}

export function verifyEmail(client: ApiClient, body: VerifyEmailInput) {
  return client.request(authContract.verifyEmail, { body });
}
