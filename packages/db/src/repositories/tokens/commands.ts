import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockUserById } from "../users/queries.js";
import { qualifiedAuthTokenColumns } from "./columns.js";
import { findActiveAuthTokenByHash } from "./queries.js";
import type {
  AuthToken,
  AuthTokenPurpose,
  FindAuthTokenInput,
  IssueAuthTokenInput,
} from "./types.js";
import { assertPositiveSeconds, assertTokenHash } from "./validation.js";

// The service generates a random token and passes its SHA-256 digest.
// Lock the user first, consistently with session and password operations.
export async function issueAuthToken(
  trx: Transaction<Database>,
  input: IssueAuthTokenInput,
): Promise<AuthToken | undefined> {
  assertTokenHash(input.token_hash);
  assertPositiveSeconds(input.ttl_seconds);
  const interval = input.min_issue_interval_seconds ?? 0;
  if (!Number.isSafeInteger(interval) || interval < 0 || interval > 3600)
    throw new RangeError("Auth token cooldown must be between 0 and 3600 seconds");

  const user = await trx
    .selectFrom("users")
    .select(["id", "email", "disabled_at", "email_verified_at"])
    .where("id", "=", input.user_id)
    .where("email", "=", input.expected_email)
    .forUpdate()
    .executeTakeFirst();

  if (
    !user ||
    user.disabled_at !== null ||
    (input.purpose === "email_verification" && user.email_verified_at !== null)
  ) {
    return undefined;
  }

  // Serialize this check with issuance by holding the user lock above.
  if (interval > 0) {
    const recent = await trx
      .selectFrom("auth_tokens")
      .select("id")
      .where("user_id", "=", user.id)
      .where("purpose", "=", input.purpose)
      .where(
        "created_at",
        ">",
        sql<Date>`statement_timestamp() - ${interval} * interval '1 second'`,
      )
      .limit(1)
      .executeTakeFirst();
    if (recent) return undefined;
  }

  // Reissuing replaces only the same purpose. Roll back the entire transaction
  // if insertion or a later operation fails, preserving the previous token.
  await trx
    .updateTable("auth_tokens")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("user_id", "=", user.id)
    .where("purpose", "=", input.purpose)
    .where("consumed_at", "is", null)
    .where("revoked_at", "is", null)
    .execute();

  return trx
    .insertInto("auth_tokens")
    .values({
      user_id: user.id,
      email: user.email,
      purpose: input.purpose,
      token_hash: input.token_hash,
      created_at: sql<Date>`statement_timestamp()`,
      expires_at: sql<Date>`statement_timestamp() + ${input.ttl_seconds} * interval '1 second'`,
    })
    .returning(qualifiedAuthTokenColumns)
    .executeTakeFirst();
}

// Consume and change the user's state in the SAME caller-owned transaction.
// The conditional UPDATE is authoritative; the initial lookup is only used
// to obtain the user ID without locking a token before its user.
export async function consumeAuthToken(
  trx: Transaction<Database>,
  input: FindAuthTokenInput,
): Promise<AuthToken | undefined> {
  const candidate = await findActiveAuthTokenByHash(trx, input);
  if (!candidate || !(await lockUserById(trx, candidate.user_id))) return undefined;

  return trx
    .updateTable("auth_tokens")
    .from("users")
    .set({ consumed_at: sql<Date>`statement_timestamp()` })
    .whereRef("users.id", "=", "auth_tokens.user_id")
    .where("auth_tokens.id", "=", candidate.id)
    .where("auth_tokens.user_id", "=", candidate.user_id)
    .where("auth_tokens.token_hash", "=", input.token_hash)
    .where("auth_tokens.purpose", "=", input.purpose)
    .where("auth_tokens.consumed_at", "is", null)
    .where("auth_tokens.revoked_at", "is", null)
    .where("auth_tokens.expires_at", ">", sql<Date>`statement_timestamp()`)
    .whereRef("auth_tokens.email", "=", "users.email")
    .where("users.disabled_at", "is", null)
    .where((eb) =>
      eb.or([
        eb("auth_tokens.purpose", "!=", "email_verification"),
        eb("users.email_verified_at", "is", null),
      ]),
    )
    .where((eb) =>
      eb.or([
        eb("auth_tokens.purpose", "!=", "password_reset"),
        eb("users.password_changed_at", "is", null),
        eb("auth_tokens.created_at", ">=", eb.ref("users.password_changed_at")),
      ]),
    )
    .returning(qualifiedAuthTokenColumns)
    .executeTakeFirst();
}

export async function revokeUserAuthTokens(
  trx: Transaction<Database>,
  userId: string,
  purpose?: AuthTokenPurpose,
): Promise<bigint> {
  if (!(await lockUserById(trx, userId))) return 0n;

  let query = trx
    .updateTable("auth_tokens")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("user_id", "=", userId)
    .where("consumed_at", "is", null)
    .where("revoked_at", "is", null);

  if (purpose !== undefined) query = query.where("purpose", "=", purpose);

  const result = await query.executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}
