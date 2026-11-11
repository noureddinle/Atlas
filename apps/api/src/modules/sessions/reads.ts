import {
  type PaginationQuery,
  PaginationQuerySchema,
  type SessionListResponse,
  UuidSchema,
} from "@software/contract";
import { type DatabaseClient, findUserById, listActiveUserSessions } from "@software/db";
import { AppError } from "@software/shared";
import { toSessionDto } from "../auth/index.js";

export interface SessionsReadServiceOptions {
  db: DatabaseClient;
}

export function createSessionsReadService({ db }: SessionsReadServiceOptions) {
  async function list(userId: string, query: PaginationQuery): Promise<SessionListResponse> {
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor =
      parsed.data.cursor === undefined ? undefined : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError("validation_error", "Invalid session cursor.");
    }

    const user = await findUserById(db, userId);

    if (!user || user.disabled_at !== null) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const page = await listActiveUserSessions(db, {
      user_id: userId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor?.success ? { after_session_id: cursor.data } : {}),
    });

    return {
      items: page.items.map(toSessionDto),
      nextCursor: page.next_cursor,
    };
  }

  return { list };
}

export type SessionsReadService = ReturnType<typeof createSessionsReadService>;
