import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  activeOauthGrants,
  issuedSincePasswordChange,
  lockActiveOauthGrant,
  revokeOauthGrant,
} from "./grants.js";
import type {
  FindOauthAccessTokenInput,
  IssueOauthTokensInput,
  OauthAccess,
  OauthGrant,
  OauthRefreshRotation,
  OauthTokenTarget,
} from "./types.js";
import {
  assertSha256Digest,
  assertTtlSeconds,
  MAX_ACCESS_TOKEN_TTL_SECONDS,
  MAX_REFRESH_TOKEN_TTL_SECONDS,
} from "./validation.js";

// Call this in the transaction that accepted the code or refresh token.
export async function issueOauthTokens(
  trx: Transaction<Database>,
  input: IssueOauthTokensInput,
): Promise<void> {
  assertSha256Digest(input.access_token_hash, "OAuth access token hash");
  assertSha256Digest(input.refresh_token_hash, "OAuth refresh token hash");
  assertTtlSeconds(input.access_ttl_seconds, MAX_ACCESS_TOKEN_TTL_SECONDS, "OAuth access token");
  assertTtlSeconds(input.refresh_ttl_seconds, MAX_REFRESH_TOKEN_TTL_SECONDS, "OAuth refresh token");

  const binding = {
    client_id: input.client_id,
    grant_id: input.grant_id,
    resource: input.resource,
    created_at: sql<Date>`statement_timestamp()`,
  };

  await trx
    .insertInto("oauth_access_tokens")
    .values({
      ...binding,
      token_hash: input.access_token_hash,
      expires_at: sql<Date>`statement_timestamp() + ${input.access_ttl_seconds} * interval '1 second'`,
    })
    .execute();

  await trx
    .insertInto("oauth_refresh_tokens")
    .values({
      ...binding,
      token_hash: input.refresh_token_hash,
      expires_at: sql<Date>`statement_timestamp() + ${input.refresh_ttl_seconds} * interval '1 second'`,
    })
    .execute();
}

/**
 * Consumes a refresh token so the service can issue the next pair. Commit a replay:
 * throwing inside the transaction would undo the revocation.
 */
export async function rotateOauthRefreshToken(
  trx: Transaction<Database>,
  input: OauthTokenTarget,
): Promise<OauthRefreshRotation> {
  assertSha256Digest(input.token_hash, "OAuth refresh token hash");

  const token = await trx
    .selectFrom("oauth_refresh_tokens")
    .select(["id", "grant_id"])
    .where("token_hash", "=", input.token_hash)
    .where("client_id", "=", input.client_id)
    .executeTakeFirst();
  const grant = token && (await lockActiveOauthGrant(trx, token.grant_id));
  if (!token || !grant) return { outcome: "invalid" };

  const rotated = await trx
    .updateTable("oauth_refresh_tokens")
    .from("users")
    .set({ consumed_at: sql<Date>`statement_timestamp()` })
    .where("users.id", "=", grant.user_id)
    .where("oauth_refresh_tokens.id", "=", token.id)
    .where("oauth_refresh_tokens.consumed_at", "is", null)
    .where("oauth_refresh_tokens.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where(issuedSincePasswordChange("oauth_refresh_tokens.created_at"))
    .returning("oauth_refresh_tokens.resource")
    .executeTakeFirst();
  if (rotated) return { outcome: "accepted", grant, ...rotated };

  const consumed = await trx
    .selectFrom("oauth_refresh_tokens")
    .select("id")
    .where("id", "=", token.id)
    .where("consumed_at", "is not", null)
    .executeTakeFirst();
  if (!consumed) return { outcome: "invalid" };

  await revokeOauthGrant(trx, grant.id);
  return { outcome: "replayed", grant };
}

/** Authenticates one MCP request. The service still checks the member's current role. */
export async function findActiveOauthAccess(
  db: Kysely<Database>,
  input: FindOauthAccessTokenInput,
): Promise<OauthAccess | undefined> {
  assertSha256Digest(input.token_hash, "OAuth access token hash");

  const row = await activeOauthGrants(db)
    .innerJoin("oauth_access_tokens", "oauth_access_tokens.grant_id", "oauth_grants.id")
    .select("oauth_access_tokens.expires_at")
    .where("oauth_access_tokens.token_hash", "=", input.token_hash)
    .where("oauth_access_tokens.resource", "=", input.resource)
    .where("oauth_access_tokens.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where(issuedSincePasswordChange("oauth_access_tokens.created_at"))
    .executeTakeFirst();
  if (!row) return undefined;

  const { expires_at, ...grant } = row;
  return { grant, expires_at };
}

/** Accepts either token type, as the OAuth revocation endpoint requires. */
export async function revokeOauthGrantByToken(
  trx: Transaction<Database>,
  input: OauthTokenTarget,
): Promise<OauthGrant | undefined> {
  assertSha256Digest(input.token_hash, "OAuth token hash");

  const token = await trx
    .selectFrom("oauth_refresh_tokens")
    .select("grant_id")
    .where("token_hash", "=", input.token_hash)
    .where("client_id", "=", input.client_id)
    .unionAll(
      trx
        .selectFrom("oauth_access_tokens")
        .select("grant_id")
        .where("token_hash", "=", input.token_hash)
        .where("client_id", "=", input.client_id),
    )
    .executeTakeFirst();

  return token && revokeOauthGrant(trx, token.grant_id);
}
