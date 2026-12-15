import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { issuedSincePasswordChange, lockActiveOauthGrant, revokeOauthGrant } from "./grants.js";
import type { IssueOauthCodeInput, OauthCodeRedemption, RedeemOauthCodeInput } from "./types.js";
import { assertSha256Digest, assertTtlSeconds, MAX_CODE_TTL_SECONDS } from "./validation.js";

export async function issueOauthCode(
  trx: Transaction<Database>,
  input: IssueOauthCodeInput,
): Promise<void> {
  assertSha256Digest(input.code_hash, "OAuth code hash");
  assertSha256Digest(input.pkce_s256, "PKCE challenge");
  assertTtlSeconds(input.ttl_seconds, MAX_CODE_TTL_SECONDS, "OAuth code");

  await trx
    .insertInto("oauth_authorization_codes")
    .values({
      client_id: input.client_id,
      grant_id: input.grant_id,
      redirect_uri: input.redirect_uri,
      resource: input.resource,
      code_hash: input.code_hash,
      pkce_s256: input.pkce_s256,
      created_at: sql<Date>`statement_timestamp()`,
      expires_at: sql<Date>`statement_timestamp() + ${input.ttl_seconds} * interval '1 second'`,
    })
    .execute();
}

/**
 * A wrong client or PKCE verifier never consumes the code or revokes its grant, so a
 * stolen code alone cannot disconnect the user. Commit a replay: throwing inside the
 * transaction would undo the revocation.
 */
export async function redeemOauthCode(
  trx: Transaction<Database>,
  input: RedeemOauthCodeInput,
): Promise<OauthCodeRedemption> {
  assertSha256Digest(input.code_hash, "OAuth code hash");
  assertSha256Digest(input.pkce_s256, "PKCE challenge");

  const code = await trx
    .selectFrom("oauth_authorization_codes")
    .select(["id", "grant_id"])
    .where("code_hash", "=", input.code_hash)
    .where("client_id", "=", input.client_id)
    .where("pkce_s256", "=", input.pkce_s256)
    .executeTakeFirst();
  const grant = code && (await lockActiveOauthGrant(trx, code.grant_id));
  if (!code || !grant) return { outcome: "invalid" };

  const redeemed = await trx
    .updateTable("oauth_authorization_codes")
    .from("users")
    .set({ consumed_at: sql<Date>`statement_timestamp()` })
    .where("users.id", "=", grant.user_id)
    .where("oauth_authorization_codes.id", "=", code.id)
    .where("oauth_authorization_codes.consumed_at", "is", null)
    .where("oauth_authorization_codes.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where(issuedSincePasswordChange("oauth_authorization_codes.created_at"))
    .returning(["oauth_authorization_codes.redirect_uri", "oauth_authorization_codes.resource"])
    .executeTakeFirst();
  if (redeemed) return { outcome: "accepted", grant, ...redeemed };

  const consumed = await trx
    .selectFrom("oauth_authorization_codes")
    .select("id")
    .where("id", "=", code.id)
    .where("consumed_at", "is not", null)
    .executeTakeFirst();
  if (!consumed) return { outcome: "invalid" };

  await revokeOauthGrant(trx, grant.id);
  return { outcome: "replayed", grant };
}
