import {
  type AcknowledgedResponse,
  AcknowledgedResponseSchema,
  SessionParamsSchema,
  sessionsContract,
} from "@software/contract";
import { appendAuditLog, type DatabaseClient, lockUserById, revokeUserSession } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";

export interface SessionsWriteServiceOptions {
  db: DatabaseClient;
}

export function createSessionsWriteService({ db }: SessionsWriteServiceOptions) {
  async function revoke(
    userId: string,
    sessionId: string,
    idempotencyKey: string,
  ): Promise<AcknowledgedResponse> {
    const parsed = SessionParamsSchema.safeParse({ sessionId });

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid session identifier.");
    }

    const targetId = parsed.data.sessionId.toLowerCase();

    return executeIdempotently<AcknowledgedResponse>({
      db,
      scope: { user_id: userId },
      key: idempotencyKey,
      method: sessionsContract.revoke.method,
      path: sessionsContract.revoke.url.replace(":sessionId", targetId),
      body: {},
      responseCode: 202,
      responseSchema: AcknowledgedResponseSchema,

      authorize: async (trx) => {
        const user = await lockUserById(trx, userId);

        if (!user || user.disabled_at !== null) {
          throw new AppError("unauthorized", "Authentication failed.");
        }
      },

      execute: async (trx) => {
        const revoked = await revokeUserSession(trx, userId, targetId);

        if (revoked) {
          await appendAuditLog(trx, {
            actor: { kind: "user", id: userId },
            action: "session.revoked",
            target: { kind: "session", id: revoked.id },
          });
        }

        return { accepted: true };
      },
    });
  }

  return { revoke };
}

export type SessionsWriteService = ReturnType<typeof createSessionsWriteService>;
