import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedSessionColumns } from "./columns.js";
import type { ListUserSessionsInput, Session, SessionPage } from "./types.js";
import { assertPageLimit, assertTokenHash } from "./validation.js";

function activeSessions(db: Kysely<Database>) {
  return db
    .selectFrom("auth_sessions")
    .innerJoin("users", "users.id", "auth_sessions.user_id")
    .select(qualifiedSessionColumns)
    .where("auth_sessions.revoked_at", "is", null)
    .where("auth_sessions.idle_expires_at", ">", sql<Date>`statement_timestamp()`)
    .where("auth_sessions.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where("users.disabled_at", "is", null)
    .where((eb) =>
      eb.or([
        eb("users.password_changed_at", "is", null),
        eb("auth_sessions.created_at", ">=", eb.ref("users.password_changed_at")),
      ]),
    );
}

export function findActiveSessionByTokenHash(
  db: Kysely<Database>,
  tokenHash: Buffer,
): Promise<Session | undefined> {
  assertTokenHash(tokenHash);
  return activeSessions(db).where("auth_sessions.token_hash", "=", tokenHash).executeTakeFirst();
}

export async function listActiveUserSessions(
  db: Kysely<Database>,
  input: ListUserSessionsInput,
): Promise<SessionPage> {
  const limit = input.limit ?? 50;
  assertPageLimit(limit);

  let query = activeSessions(db)
    .where("auth_sessions.user_id", "=", input.user_id)
    .orderBy("auth_sessions.created_at", "desc")
    .orderBy("auth_sessions.id", "desc")
    .limit(limit + 1);

  if (input.after_session_id !== undefined) {
    query = query.where(sql<boolean>`
      (auth_sessions.created_at, auth_sessions.id) < (
        SELECT cursor.created_at, cursor.id
        FROM public.auth_sessions AS cursor
        WHERE cursor.id = ${input.after_session_id}::uuid
          AND cursor.user_id = ${input.user_id}::uuid
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);

  return {
    items,
    next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null,
  };
}

export function findActiveUserSessionById(
  db: Kysely<Database>,
  userId: string,
  sessionId: string,
): Promise<Session | undefined> {
  return activeSessions(db)
    .where("auth_sessions.user_id", "=", userId)
    .where("auth_sessions.id", "=", sessionId)
    .executeTakeFirst();
}
