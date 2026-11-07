import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockUserCredentialsById } from "../users/credentials.js";
import { lockUserById } from "../users/queries.js";
import { qualifiedSessionColumns } from "./columns.js";
import type { CreateSessionInput, Session, TouchSessionInput } from "./types.js";
import { assertPositiveSeconds, assertTokenHash } from "./validation.js";

export async function createSession(
  trx: Transaction<Database>,
  input: CreateSessionInput,
): Promise<Session | undefined> {
  assertTokenHash(input.token_hash);
  assertPositiveSeconds(input.idle_ttl_seconds);
  assertPositiveSeconds(input.ttl_seconds);

  if (input.idle_ttl_seconds > input.ttl_seconds) {
    throw new RangeError("Idle session duration must not exceed absolute duration");
  }

  // The auth service supplies the stored hash it successfully verified.
  // Reject a login whose password was changed before this lock was acquired.
  const user = await lockUserCredentialsById(trx, input.user_id);
  if (!user || user.disabled_at !== null || user.password_hash !== input.expected_password_hash) {
    return undefined;
  }

  return trx
    .insertInto("auth_sessions")
    .values({
      user_id: input.user_id,
      token_hash: input.token_hash,
      created_at: sql<Date>`statement_timestamp()`,
      last_seen_at: sql<Date>`statement_timestamp()`,
      idle_expires_at: sql<Date>`statement_timestamp() + ${input.idle_ttl_seconds} * interval '1 second'`,
      expires_at: sql<Date>`statement_timestamp() + ${input.ttl_seconds} * interval '1 second'`,
    })
    .returning(qualifiedSessionColumns)
    .executeTakeFirst();
}

export async function touchSession(
  trx: Transaction<Database>,
  input: TouchSessionInput,
): Promise<Session | undefined> {
  assertPositiveSeconds(input.idle_ttl_seconds);

  const user = await lockUserById(trx, input.user_id);
  if (!user || user.disabled_at !== null) return undefined;

  return trx
    .updateTable("auth_sessions")
    .from("users")
    .set({
      last_seen_at: sql<Date>`greatest(auth_sessions.last_seen_at, statement_timestamp())`,
      idle_expires_at: sql<Date>`least(
        auth_sessions.expires_at,
        greatest(
          auth_sessions.idle_expires_at,
          statement_timestamp() + ${input.idle_ttl_seconds} * interval '1 second'
        )
      )`,
    })
    .whereRef("users.id", "=", "auth_sessions.user_id")
    .where("auth_sessions.user_id", "=", input.user_id)
    .where("auth_sessions.id", "=", input.session_id)
    .where("auth_sessions.revoked_at", "is", null)
    .where("auth_sessions.idle_expires_at", ">", sql<Date>`statement_timestamp()`)
    .where("auth_sessions.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where("users.disabled_at", "is", null)
    .where((eb) =>
      eb.or([
        eb("users.password_changed_at", "is", null),
        eb("auth_sessions.created_at", ">=", eb.ref("users.password_changed_at")),
      ]),
    )
    .returning(qualifiedSessionColumns)
    .executeTakeFirst();
}

export async function revokeUserSession(
  trx: Transaction<Database>,
  userId: string,
  sessionId: string,
): Promise<Session | undefined> {
  if (!(await lockUserById(trx, userId))) return undefined;

  return trx
    .updateTable("auth_sessions")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("user_id", "=", userId)
    .where("id", "=", sessionId)
    .where("revoked_at", "is", null)
    .returning(qualifiedSessionColumns)
    .executeTakeFirst();
}

export async function revokeUserSessions(
  trx: Transaction<Database>,
  userId: string,
  exceptSessionId?: string,
): Promise<bigint> {
  if (!(await lockUserById(trx, userId))) return 0n;

  let query = trx
    .updateTable("auth_sessions")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("user_id", "=", userId)
    .where("revoked_at", "is", null);

  if (exceptSessionId !== undefined) query = query.where("id", "!=", exceptSessionId);

  const result = await query.executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}
