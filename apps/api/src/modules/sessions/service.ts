import {
  type AcknowledgedResponse,
  AcknowledgedResponseSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  type SessionListResponse,
  SessionParamsSchema,
  sessionsContract,
  UuidSchema,
} from "@software/contract";
import {
  appendAuditLog,
  type DatabaseClient,
  findUserById,
  listActiveUserSessions,
  lockUserById,
  revokeUserSession,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { toSessionDto } from "../auth/mappers.js";

export interface SessionsServiceOptions {
  db: DatabaseClient;
}

export function createSessionsService({
  db,
}: SessionsServiceOptions) {
  async function list(
    userId: string,
    query: PaginationQuery,
  ): Promise<SessionListResponse> {
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError(
        "validation_error",
        "Invalid session cursor.",
      );
    }

    const user = await findUserById(db, userId);

    if (!user || user.disabled_at !== null) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const page = await listActiveUserSessions(db, {
      user_id: userId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor?.success
        ? { after_session_id: cursor.data }
        : {}),
    });

    return {
      items: page.items.map(toSessionDto),
      nextCursor: page.next_cursor,
    };
  }

  async function revoke(
    userId: string,
    sessionId: string,
    idempotencyKey: string,
  ): Promise<AcknowledgedResponse> {
    const parsed = SessionParamsSchema.safeParse({ sessionId });

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid session identifier.",
      );
    }

    const targetId = parsed.data.sessionId.toLowerCase();

    return executeIdempotently<AcknowledgedResponse>({
      db,
      scope: { user_id: userId },
      key: idempotencyKey,
      method: sessionsContract.revoke.method,
      path: sessionsContract.revoke.url.replace(
        ":sessionId",
        targetId,
      ),
      body: {},
      responseCode: 202,
      responseSchema: AcknowledgedResponseSchema,

      authorize: async (trx) => {
        const user = await lockUserById(trx, userId);

        if (!user || user.disabled_at !== null) {
          throw new AppError(
            "unauthorized",
            "Authentication failed.",
          );
        }
      },

      execute: async (trx) => {
        const revoked = await revokeUserSession(
          trx,
          userId,
          targetId,
        );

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

  return { list, revoke };
}

export type SessionsService =
  ReturnType<typeof createSessionsService>;