import type { AcknowledgedResponse, Session, User } from "@software/contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type ChangePasswordInput,
  changePassword,
  getCurrentSession,
  type LoginInput,
  login,
  logout,
  logoutAll,
  type RegisterInput,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
  register,
  requestEmailVerification,
  requestPasswordReset,
  resetPassword,
  type VerifyEmailInput,
  verifyEmail,
} from "../../api/auth.js";
import { type ApiRequestError, isApiRequestError, isUnauthorizedError } from "../../api/errors.js";
import type { SessionScope } from "../../lib/scope.js";
import { credentialFor, useApiContext, useSessionScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { userKeys } from "../users/keys.js";
import { authKeys } from "./keys.js";

export type LoginResult =
  | { readonly status: "authenticated"; readonly user: User; readonly session: Session }
  /**
   * The account requires MFA. `POST /v1/auth/mfa/verify` is declared in the
   * contract but not mounted, so the challenge cannot be completed and its
   * one-time token is discarded rather than cached.
   */
  | { readonly status: "mfa_required"; readonly expiresAt: string };

export type LogoutResult =
  | { readonly serverRevoked: true }
  | { readonly serverRevoked: false; readonly reason: ApiRequestError | null };

/**
 * Stores browser session metadata and its CSRF proof; mutation data contains
 * only the sanitized user/session. The server replaces the previous cookie session.
 */
export function useLogin() {
  const { client, sessions } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation<LoginResult, ApiRequestError, LoginInput>({
    mutationFn: async (input) => {
      const response = await login(client, input);
      if (!("csrfToken" in response))
        return { status: "mfa_required", expiresAt: response.expiresAt };
      const { user, session, csrfToken } = response;
      queryClient.setQueryData(authKeys.current({ sessionId: session.id }), { user, session });
      const { replaced } = sessions.establish({ sessionId: session.id, csrfToken });
      if (replaced?.authorization()) void logout(client, replaced).catch(() => undefined);
      return { status: "authenticated", user, session };
    },
    // The variables hold the password.
    gcTime: 0,
  });
}

/** Generic acknowledgement whether or not the email is registered. */
export function useRegister() {
  const { client } = useApiContext();
  return useMutation<AcknowledgedResponse, ApiRequestError, RegisterInput>({
    mutationFn: (input) => register(client, input),
    gcTime: 0,
  });
}

/**
 * Signs out locally at once (cancelling private reads and clearing caches),
 * then revokes the server session with a detached credential.
 */
export function useLogout() {
  const { client, sessions } = useApiContext();
  return useMutation<LogoutResult, ApiRequestError, void>({
    mutationFn: async () => {
      sessions.cancelRestore();
      const snapshot = sessions.getSnapshot();
      const credential =
        snapshot.status === "authenticated" ? sessions.end(snapshot.sessionId, "logout") : null;
      if (!credential) return { serverRevoked: false, reason: null };
      try {
        await logout(client, credential);
        return { serverRevoked: true };
      } catch (error) {
        if (!isApiRequestError(error)) throw error;
        return { serverRevoked: false, reason: error };
      }
    },
  });
}

/**
 * Revokes every session of the user. The local session ends only after the
 * server confirms, so a failure leaves the user signed in and informed.
 */
export function useLogoutAll() {
  const context = useApiContext();
  return useSubmission<SessionScope, void, AcknowledgedResponse>({
    scope: useSessionScope(),
    mutationFn: async ({ scope }) => {
      const result = await logoutAll(context.client, credentialFor(context, scope));
      context.sessions.end(scope.sessionId, "logout");
      return result;
    },
  });
}

export function useRequestPasswordReset() {
  const { client } = useApiContext();
  return useMutation<AcknowledgedResponse, ApiRequestError, RequestPasswordResetInput>({
    mutationFn: (input) => requestPasswordReset(client, input),
    gcTime: 0,
  });
}

/** Completes a reset from the emailed token. The server revokes all of the user's sessions. */
export function useResetPassword() {
  const { client } = useApiContext();
  return useMutation<AcknowledgedResponse, ApiRequestError, ResetPasswordInput>({
    mutationFn: (input) => resetPassword(client, input),
    gcTime: 0,
  });
}

/**
 * Success revokes every session, so the local session ends and the user signs
 * in again. A 401 may mean a wrong current password, so the session is
 * re-checked instead of being expired on the spot.
 */
export function useChangePassword() {
  const context = useApiContext();
  return useSubmission<SessionScope, ChangePasswordInput, AcknowledgedResponse>({
    scope: useSessionScope(),
    sensitive: true,
    mutationFn: async ({ scope, input }) => {
      const credential = credentialFor(context, scope);
      try {
        const result = await changePassword(context.client, credential, input);
        context.sessions.end(scope.sessionId, "credentials_changed");
        return result;
      } catch (error) {
        if (isUnauthorizedError(error)) {
          // This read reports 401 normally, expiring the session only if it really ended.
          void getCurrentSession(context.client, credential).catch(() => undefined);
        }
        throw error;
      }
    },
  });
}

export function useRequestEmailVerification() {
  const context = useApiContext();
  return useSubmission<SessionScope, void, AcknowledgedResponse>({
    scope: useSessionScope(),
    mutationFn: ({ scope }) =>
      requestEmailVerification(context.client, credentialFor(context, scope)),
  });
}

/** Public: confirms the emailed token, then refreshes the signed-in user if any. */
export function useVerifyEmail() {
  const { client, sessions } = useApiContext();
  const queryClient = useQueryClient();
  return useMutation<AcknowledgedResponse, ApiRequestError, VerifyEmailInput>({
    mutationFn: (input) => verifyEmail(client, input),
    onSuccess: () => {
      const { sessionId } = sessions.getSnapshot();
      if (sessionId === null) return;
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.current({ sessionId }) }),
        queryClient.invalidateQueries({ queryKey: userKeys.current({ sessionId }) }),
      ]);
    },
    gcTime: 0,
  });
}
