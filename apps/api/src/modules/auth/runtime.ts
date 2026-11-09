import { SecretTokenSchema } from "@software/contract";
import { createSecretToken, hashSecretToken } from "@software/crypto";
import {
  type AuthTokenPurpose,
  type DatabaseTransaction,
  findActiveUserSessionById,
  issueAuthToken,
  lockUserById,
  type User,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthenticatedSession, AuthServiceOptions } from "./service.js";

export function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}
export function invalidAuthToken(): AppError {
  return new AppError("validation_error", "This link is invalid or expired. Request a new one.");
}
export function authTokenHash(token: string): Buffer {
  const parsed = SecretTokenSchema.safeParse(token);
  if (!parsed.success) throw invalidAuthToken();
  return Buffer.from(hashSecretToken(parsed.data), "hex");
}
function duration(value: number, max: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new RangeError(`${label} must be between 1 and ${max} seconds`);
  return value;
}
export function createAuthRuntime(options: AuthServiceOptions, dummyHash: string) {
  const absoluteTtlSeconds = duration(
    options.absoluteTtlSeconds ?? 86400,
    2592000,
    "Absolute session duration",
  );
  const idleTtlSeconds = duration(
    options.idleTtlSeconds ?? 1800,
    absoluteTtlSeconds,
    "Idle session duration",
  );
  const verificationTtlSeconds = duration(
    options.verificationTtlSeconds ?? 86400,
    86400,
    "Verification duration",
  );
  const resetTtlSeconds = duration(
    options.resetTtlSeconds ?? 1800,
    3600,
    "Password reset duration",
  );
  const tokenCooldownSeconds = duration(options.tokenCooldownSeconds ?? 60, 3600, "Email cooldown");
  async function prepareEmail(): Promise<void> {
    if (!options.emails)
      throw new AppError("service_unavailable", "Email delivery is unavailable.");
    try {
      await options.emails.prepare();
    } catch {
      throw new AppError("service_unavailable", "Email delivery is unavailable.");
    }
  }
  async function scheduleToken(
    trx: DatabaseTransaction,
    user: User,
    purpose: AuthTokenPurpose,
  ): Promise<void> {
    if (!options.emails)
      throw new AppError("service_unavailable", "Email delivery is unavailable.");
    const secret = createSecretToken(purpose === "email_verification" ? "verify" : "reset");
    const issued = await issueAuthToken(trx, {
      user_id: user.id,
      expected_email: user.email,
      purpose,
      token_hash: Buffer.from(secret.hash, "hex"),
      ttl_seconds: purpose === "email_verification" ? verificationTtlSeconds : resetTtlSeconds,
      min_issue_interval_seconds: tokenCooldownSeconds,
    });
    if (!issued) return;
    try {
      await options.emails.enqueue(trx, {
        email: issued.email,
        purpose,
        token: secret.token,
        expiresAt: issued.expires_at,
      });
    } catch {
      throw new AppError("service_unavailable", "Email delivery is unavailable.");
    }
  }
  return { ...options, dummyHash, absoluteTtlSeconds, idleTtlSeconds, prepareEmail, scheduleToken };
}
export type AuthRuntime = ReturnType<typeof createAuthRuntime>;

/** Recheck after locking the user: a revoked session must not authorize a new mutation. */
export async function requireCurrentAuthSession(
  trx: DatabaseTransaction,
  identity: AuthenticatedSession,
): Promise<User> {
  if (identity.session.user_id !== identity.user.id) throw authenticationFailed();
  const user = await lockUserById(trx, identity.user.id);
  if (
    !user ||
    user.disabled_at !== null ||
    !(await findActiveUserSessionById(trx, user.id, identity.session.id))
  )
    throw authenticationFailed();
  return user;
}
