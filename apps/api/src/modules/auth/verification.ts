import { type VerifyEmailBody, VerifyEmailBodySchema } from "@software/contract";
import {
  consumeAuthToken,
  revokeUserAuthTokens,
  verifyUserEmail,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  type AuthRuntime,
  authTokenHash,
  invalidAuthToken,
  requireCurrentAuthSession,
} from "./runtime.js";
import type { AuthenticatedSession } from "./service.js";

export function createAuthVerification(runtime: AuthRuntime) {
  async function requestEmailVerification(identity: AuthenticatedSession): Promise<void> {
    await runtime.prepareEmail();
    await withTransaction(runtime.db, async (trx) => {
      const user = await requireCurrentAuthSession(trx, identity);
      if (user.email_verified_at === null)
        await runtime.scheduleToken(trx, user, "email_verification");
    });
  }
  async function verifyEmail(body: VerifyEmailBody): Promise<void> {
    const parsed = VerifyEmailBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid verification details.");
    await withTransaction(runtime.db, async (trx) => {
      const token = await consumeAuthToken(trx, {
        token_hash: authTokenHash(parsed.data.token),
        purpose: "email_verification",
      });
      if (!token || !(await verifyUserEmail(trx, token.user_id, token.email)))
        throw invalidAuthToken();
      await revokeUserAuthTokens(trx, token.user_id, "email_verification");
    });
  }
  return { requestEmailVerification, verifyEmail };
}
