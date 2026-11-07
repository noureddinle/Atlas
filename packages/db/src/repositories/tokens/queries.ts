import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { qualifiedAuthTokenColumns } from "./columns.js";
import type { AuthToken, FindAuthTokenInput } from "./types.js";
import { assertTokenHash } from "./validation.js";

// A lookup does not reserve a token. Use consumeAuthToken for verification/reset.
export function findActiveAuthTokenByHash(
  db: Kysely<Database>,
  input: FindAuthTokenInput,
): Promise<AuthToken | undefined> {
  assertTokenHash(input.token_hash);

  return db
    .selectFrom("auth_tokens")
    .innerJoin("users", "users.id", "auth_tokens.user_id")
    .select(qualifiedAuthTokenColumns)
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
    .executeTakeFirst();
}
