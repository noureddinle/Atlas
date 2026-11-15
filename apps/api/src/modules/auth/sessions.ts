import { type LoginBody, SecretTokenSchema } from "@software/contract";
import { createSecretToken, hashSecretToken } from "@software/crypto";
import {
  createSession,
  findActiveSessionByTokenHash,
  findUserById,
  findUserCredentialsByEmail,
  lockUserById,
  revokeUserSession,
  revokeUserSessions,
  touchSession,
  withTransaction,
} from "@software/db";
import { type AuthRuntime, authenticationFailed } from "./runtime.js";
import type { AuthenticatedSession, LoginResult } from "./types.js";

export function createAuthSessions(runtime: AuthRuntime) {
  const { db, passwords, dummyHash, idleTtlSeconds, absoluteTtlSeconds } = runtime;
  async function login(
    input: LoginBody,
    options: { replaceToken?: string } = {},
  ): Promise<LoginResult> {
    const credentials = await findUserCredentialsByEmail(db, input.email);

    const validPassword = await passwords.verify(
      credentials?.password_hash ?? dummyHash,
      input.password,
    );

    if (!credentials || !validPassword || credentials.disabled_at !== null) {
      throw authenticationFailed();
    }

    const previous = options.replaceToken
      ? await findActiveSessionByTokenHash(
          db,
          Buffer.from(hashSecretToken(options.replaceToken), "hex"),
        )
      : undefined;
    const secret = createSecretToken("session");

    return withTransaction(db, async (trx) => {
      // Stable user-lock order also covers account switches in one browser.
      if (previous) {
        for (const userId of [...new Set([credentials.id, previous.user_id])].sort()) {
          await lockUserById(trx, userId);
        }
      }
      const session = await createSession(trx, {
        user_id: credentials.id,
        token_hash: Buffer.from(secret.hash, "hex"),
        expected_password_hash: credentials.password_hash,
        idle_ttl_seconds: idleTtlSeconds,
        ttl_seconds: absoluteTtlSeconds,
      });

      if (!session) throw authenticationFailed();

      const user = await findUserById(trx, session.user_id);

      if (!user || user.disabled_at !== null) {
        throw authenticationFailed();
      }

      if (previous) await revokeUserSession(trx, previous.user_id, previous.id);
      return { user, session, token: secret.token };
    });
  }

  async function authenticate(token: string): Promise<AuthenticatedSession> {
    const parsed = SecretTokenSchema.safeParse(token);

    if (!parsed.success) throw authenticationFailed();

    const tokenHash = Buffer.from(hashSecretToken(parsed.data), "hex");

    return withTransaction(db, async (trx) => {
      const existing = await findActiveSessionByTokenHash(trx, tokenHash);

      if (!existing) throw authenticationFailed();

      const session = await touchSession(trx, {
        user_id: existing.user_id,
        session_id: existing.id,
        idle_ttl_seconds: idleTtlSeconds,
      });

      if (!session) throw authenticationFailed();

      const user = await findUserById(trx, session.user_id);

      if (!user || user.disabled_at !== null) {
        throw authenticationFailed();
      }

      return { user, session };
    });
  }

  async function logout(identity: AuthenticatedSession): Promise<void> {
    await withTransaction(db, async (trx) => {
      await revokeUserSession(trx, identity.user.id, identity.session.id);
    });
  }

  async function logoutAll(identity: AuthenticatedSession): Promise<void> {
    await withTransaction(db, async (trx) => {
      await revokeUserSessions(trx, identity.user.id);
    });
  }

  return { login, authenticate, logout, logoutAll };
}
