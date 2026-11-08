import { type LoginBody, SecretTokenSchema } from "@software/contract";
import type { PasswordHasher } from "@software/crypto";
import { createSecretToken, hashSecretToken } from "@software/crypto";
import {
  createSession,
  type Database,
  findActiveSessionByTokenHash,
  findUserById,
  findUserCredentialsByEmail,
  revokeUserSession,
  revokeUserSessions,
  type Session,
  touchSession,
  type User,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import type { Kysely } from "kysely";

export interface AuthenticatedSession {
  user: User;
  session: Session;
}

export interface LoginResult extends AuthenticatedSession {
  token: string;
}

export interface AuthServiceOptions {
  db: Kysely<Database>;
  passwords: Pick<PasswordHasher, "hash" | "verify">;
  idleTtlSeconds?: number;
  absoluteTtlSeconds?: number;
}

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export async function createAuthService({
  db,
  passwords,
  idleTtlSeconds = 30 * 60,
  absoluteTtlSeconds = 24 * 60 * 60,
}: AuthServiceOptions) {
  if (
    !Number.isSafeInteger(absoluteTtlSeconds) ||
    absoluteTtlSeconds < 1 ||
    absoluteTtlSeconds > 30 * 24 * 60 * 60
  ) {
    throw new RangeError("Absolute session duration must be 1–2592000 seconds");
  }

  if (
    !Number.isSafeInteger(idleTtlSeconds) ||
    idleTtlSeconds < 1 ||
    idleTtlSeconds > absoluteTtlSeconds
  ) {
    throw new RangeError("Idle duration must be positive and within absolute duration");
  }

  const dummyHash = await passwords.hash(createSecretToken().token);

  async function login(input: LoginBody): Promise<LoginResult> {
    const credentials = await findUserCredentialsByEmail(db, input.email);

    const validPassword = await passwords.verify(
      credentials?.password_hash ?? dummyHash,
      input.password,
    );

    if (!credentials || !validPassword || credentials.disabled_at !== null) {
      throw authenticationFailed();
    }

    const secret = createSecretToken("session");

    return withTransaction(db, async (trx) => {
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

export type AuthService = Awaited<ReturnType<typeof createAuthService>>;
