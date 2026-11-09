import {
  type ChangePasswordBody,
  ChangePasswordBodySchema,
  type RequestPasswordResetBody,
  RequestPasswordResetBodySchema,
  type ResetPasswordBody,
  ResetPasswordBodySchema,
} from "@software/contract";
import {
  consumeAuthToken,
  findUserByEmail,
  findUserCredentialsById,
  lockUserCredentialsById,
  replaceUserPassword,
  revokeUserAuthTokens,
  revokeUserSessions,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  type AuthRuntime,
  authenticationFailed,
  authTokenHash,
  invalidAuthToken,
  requireCurrentAuthSession,
} from "./runtime.js";
import type { AuthenticatedSession } from "./service.js";

export function createAuthPasswords(runtime: AuthRuntime) {
  async function requestPasswordReset(body: RequestPasswordResetBody): Promise<void> {
    const parsed = RequestPasswordResetBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid password reset request.");
    await runtime.prepareEmail();
    const user = await findUserByEmail(runtime.db, parsed.data.email);
    if (!user || user.disabled_at !== null) return;
    await withTransaction(runtime.db, (trx) => runtime.scheduleToken(trx, user, "password_reset"));
  }
  async function resetPassword(body: ResetPasswordBody): Promise<void> {
    const parsed = ResetPasswordBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid password reset details.");
    const hash = authTokenHash(parsed.data.token);
    const passwordHash = await runtime.passwords.hash(parsed.data.password);
    await withTransaction(runtime.db, async (trx) => {
      const token = await consumeAuthToken(trx, { token_hash: hash, purpose: "password_reset" });
      if (!token) throw invalidAuthToken();
      const credentials = await lockUserCredentialsById(trx, token.user_id);
      if (!credentials || credentials.disabled_at !== null) throw invalidAuthToken();
      const user = await replaceUserPassword(trx, credentials.id, {
        expected_password_hash: credentials.password_hash,
        password_hash: passwordHash,
      });
      if (!user) throw invalidAuthToken();
      await revokeUserSessions(trx, user.id);
      await revokeUserAuthTokens(trx, user.id, "password_reset");
    });
  }
  async function changePassword(
    identity: AuthenticatedSession,
    body: ChangePasswordBody,
  ): Promise<void> {
    const parsed = ChangePasswordBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid password change details.");
    const credentials = await findUserCredentialsById(runtime.db, identity.user.id);
    const valid = await runtime.passwords.verify(
      credentials?.password_hash ?? runtime.dummyHash,
      parsed.data.currentPassword,
    );
    if (!credentials || credentials.disabled_at !== null || !valid) throw authenticationFailed();
    const passwordHash = await runtime.passwords.hash(parsed.data.newPassword);
    await withTransaction(runtime.db, async (trx) => {
      await requireCurrentAuthSession(trx, identity);
      const user = await replaceUserPassword(trx, credentials.id, {
        expected_password_hash: credentials.password_hash,
        password_hash: passwordHash,
      });
      if (!user) throw authenticationFailed();
      await revokeUserSessions(trx, user.id);
      await revokeUserAuthTokens(trx, user.id, "password_reset");
    });
  }
  return { requestPasswordReset, resetPassword, changePassword };
}
