import type { OauthRevokeBody, OauthTokenBody, OauthTokenResponse } from "@atlas/contract";
import { createSecretToken, hashSecretToken } from "@atlas/crypto";
import {
  appendAuditLog,
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveOauthClient,
  issueOauthTokens,
  type OauthCodeRedemption,
  type OauthGrant,
  type OauthRefreshRotation,
  redeemOauthCode,
  revokeOauthGrantByToken,
  rotateOauthRefreshToken,
  withTransaction,
} from "@atlas/db";
import { OauthError } from "./errors.js";

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const digest = (value: string) => Buffer.from(hashSecretToken(value), "hex");

function consume(
  trx: DatabaseTransaction,
  body: OauthTokenBody,
): Promise<OauthCodeRedemption | OauthRefreshRotation> {
  const { client_id } = body;

  return body.grant_type === "authorization_code"
    ? redeemOauthCode(trx, {
        client_id,
        code_hash: digest(body.code),
        pkce_s256: digest(body.code_verifier),
      })
    : rotateOauthRefreshToken(trx, { client_id, token_hash: digest(body.refresh_token) });
}

type Accepted = Extract<OauthCodeRedemption | OauthRefreshRotation, { outcome: "accepted" }>;

/** The optional parameters may repeat what was approved, but never change it. */
function assertSameRequest(body: OauthTokenBody, accepted: Accepted): void {
  if (body.resource !== undefined && body.resource !== accepted.resource) {
    throw new OauthError("invalid_target", "The resource differs from the approved one.");
  }

  if (body.grant_type === "refresh_token") {
    const { scopes } = accepted.grant;
    if (body.scope?.split(" ").some((scope) => !scopes.includes(scope))) {
      throw new OauthError("invalid_scope", "The scope exceeds what the user approved.");
    }
  } else if (
    body.redirect_uri !== undefined &&
    "redirect_uri" in accepted &&
    body.redirect_uri !== accepted.redirect_uri
  ) {
    throw new OauthError("invalid_grant", "The redirect URI differs from the approved one.");
  }
}

async function issue(
  trx: DatabaseTransaction,
  { grant, resource }: Accepted,
): Promise<OauthTokenResponse> {
  const access = createSecretToken("mcp");
  const refresh = createSecretToken("mcprefresh");

  await issueOauthTokens(trx, {
    client_id: grant.client_id,
    grant_id: grant.id,
    resource,
    access_token_hash: Buffer.from(access.hash, "hex"),
    access_ttl_seconds: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token_hash: Buffer.from(refresh.hash, "hex"),
    refresh_ttl_seconds: REFRESH_TOKEN_TTL_SECONDS,
  });

  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refresh.token,
    scope: grant.scopes.join(" "),
  };
}

function auditGrant(
  trx: DatabaseTransaction,
  grant: OauthGrant,
  action: "oauth_grant.revoked" | "oauth_grant.replay_detected",
) {
  return appendAuditLog(trx, {
    merchant_id: grant.merchant_id,
    actor: { kind: "system", name: "api" },
    action,
    target: { kind: "oauth_grant", id: grant.id },
    metadata: { related_user_id: grant.user_id },
  });
}

/** What MCP clients call directly, without the user being there. */
export function createOauthTokens({ db }: { db: DatabaseClient }) {
  async function exchange(body: OauthTokenBody): Promise<OauthTokenResponse> {
    if (!(await findActiveOauthClient(db, body.client_id))) {
      throw new OauthError("invalid_client", "This client is not registered.");
    }

    const tokens = await withTransaction(db, async (trx) => {
      const consumed = await consume(trx, body);

      if (consumed.outcome === "accepted") {
        assertSameRequest(body, consumed);
        return issue(trx, consumed);
      }

      // Return instead of throwing: a replay just revoked the grant, and that must be saved.
      if (consumed.outcome === "replayed") {
        await auditGrant(trx, consumed.grant, "oauth_grant.replay_detected");
      }
      return undefined;
    });

    if (!tokens) {
      throw new OauthError("invalid_grant", "The code or refresh token is no longer valid.");
    }

    return tokens;
  }

  /** Ends the whole connection. An unknown token also succeeds, as RFC 7009 asks. */
  async function revoke({ client_id, token }: OauthRevokeBody): Promise<void> {
    await withTransaction(db, async (trx) => {
      const grant = await revokeOauthGrantByToken(trx, { client_id, token_hash: digest(token) });
      if (grant) await auditGrant(trx, grant, "oauth_grant.revoked");
    });
  }

  return { exchange, revoke };
}
