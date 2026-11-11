import { createSecretToken } from "@software/crypto";
import { createAuthPasswords } from "./passwords.js";
import { createAuthRegistration } from "./registration.js";
import { createAuthRuntime } from "./runtime.js";
import { createAuthSessions } from "./sessions.js";
import type { AuthServiceOptions } from "./types.js";
import { createAuthVerification } from "./verification.js";

export type { AuthenticatedSession, AuthServiceOptions, LoginResult } from "./types.js";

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
