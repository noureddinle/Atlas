import type { PasswordHasher } from "@software/crypto";
import { createSecretToken } from "@software/crypto";
import type { DatabaseClient, Session, User } from "@software/db";
import type { AuthEmailScheduler } from "./email.js";
import { createAuthPasswords } from "./passwords.js";
import { createAuthRegistration } from "./registration.js";
import { createAuthRuntime } from "./runtime.js";
import { createAuthSessions } from "./sessions.js";
import { createAuthVerification } from "./verification.js";

export interface AuthenticatedSession {
  user: User;
  session: Session;
}
export interface LoginResult extends AuthenticatedSession {
  token: string;
}
export interface AuthServiceOptions {
  db: DatabaseClient;
  passwords: Pick<PasswordHasher, "hash" | "verify">;
  /** Required for registration and email-token requests; missing delivery fails closed. */
  emails?: AuthEmailScheduler;
  idleTtlSeconds?: number;
  absoluteTtlSeconds?: number;
  verificationTtlSeconds?: number;
  resetTtlSeconds?: number;
  tokenCooldownSeconds?: number;
}

export async function createAuthService(options: AuthServiceOptions) {
  const dummyHash = await options.passwords.hash(createSecretToken().token);
  const runtime = createAuthRuntime(options, dummyHash);
  return {
    ...createAuthSessions(runtime),
    ...createAuthRegistration(runtime),
    ...createAuthPasswords(runtime),
    ...createAuthVerification(runtime),
  };
}
export type AuthService = Awaited<ReturnType<typeof createAuthService>>;
