import {
  accountsContract,
  type DecideOauthAuthorizationBody,
  type McpReadScope,
  type OauthAuthorizationQuery,
  type OauthAuthorizationRequest,
  OauthAuthorizationRequestSchema,
  type OauthAuthorizationResponse,
  type OauthRedirectResponse,
} from "@atlas/contract";
import { createSecretToken } from "@atlas/crypto";
import {
  appendAuditLog,
  approveOauthGrant,
  type DatabaseClient,
  findActiveOauthClient,
  issueOauthCode,
  type OauthClient,
  withTransaction,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { McpResource } from "../../http/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";
import { parseScopes, withoutEmpty } from "./parameters.js";
import { buildRedirectUrl, isRegisteredRedirect } from "./redirects.js";

const CODE_TTL_SECONDS = 60;

type CheckedRequest =
  | { scopes: McpReadScope[] }
  | {
      error: "invalid_request" | "unsupported_response_type" | "invalid_target" | "invalid_scope";
    };

export interface OauthConsentOptions {
  db: DatabaseClient;
  resource: McpResource;
}

/** What the consent page needs: check the client's request, then record the user's answer. */
export function createOauthConsent({ db, resource }: OauthConsentOptions) {
  // Until this passes, the address could belong to an attacker, so nothing is sent there.
  async function loadClient(request: OauthAuthorizationQuery): Promise<OauthClient> {
    const client = await findActiveOauthClient(db, request.client_id);

    if (!client || !isRegisteredRedirect(client.redirect_uris, request.redirect_uri)) {
      throw new AppError("validation_error", "This app or its return address is not registered.");
    }

    return client;
  }

  function check(request: OauthAuthorizationQuery): CheckedRequest {
    const parsed = OauthAuthorizationRequestSchema.safeParse(request);

    if (!parsed.success) {
      const { response_type } = request;
      const unsupported = typeof response_type === "string" && response_type !== "code";
      return { error: unsupported ? "unsupported_response_type" : "invalid_request" };
    }

    if (parsed.data.resource !== resource.url) return { error: "invalid_target" };

    const scopes = parseScopes(parsed.data.scope);
    return scopes ? { scopes } : { error: "invalid_scope" };
  }

  function answer(
    request: OauthAuthorizationQuery,
    result: { code: string } | { error: string },
  ): string {
    const state = OauthAuthorizationRequestSchema.shape.state.safeParse(request.state);

    return buildRedirectUrl(request.redirect_uri, {
      ...result,
      state: state.data,
      iss: resource.issuer,
    });
  }

  async function inspect(query: OauthAuthorizationQuery): Promise<OauthAuthorizationResponse> {
    const request = withoutEmpty(query);
    const client = await loadClient(request);
    const checked = check(request);

    if ("error" in checked) {
      return { outcome: "redirect", redirectUrl: answer(request, checked) };
    }

    return {
      outcome: "consent",
      client: { id: client.id, name: client.name },
      redirectHost: new URL(request.redirect_uri).host,
      scopes: checked.scopes,
    };
  }

  async function approve(
    userId: string,
    merchantId: string,
    request: OauthAuthorizationRequest,
    scopes: McpReadScope[],
  ): Promise<string> {
    const code = createSecretToken("mcpcode");

    await withTransaction(db, async (trx) => {
      // A user can only share what their own role lets them read.
      const { roles } = accountsContract.list.config.access;
      await lockMerchantAccess(trx, userId, merchantId, roles);

      const grant = await approveOauthGrant(trx, {
        client_id: request.client_id,
        merchant_id: merchantId,
        user_id: userId,
        scopes,
      });

      await issueOauthCode(trx, {
        client_id: request.client_id,
        grant_id: grant.id,
        redirect_uri: request.redirect_uri,
        resource: request.resource,
        code_hash: Buffer.from(code.hash, "hex"),
        pkce_s256: Buffer.from(request.code_challenge, "base64url"),
        ttl_seconds: CODE_TTL_SECONDS,
      });

      await appendAuditLog(trx, {
        merchant_id: grant.merchant_id,
        actor: { kind: "user", id: userId },
        action: "oauth_grant.approved",
        target: { kind: "oauth_grant", id: grant.id },
      });
    });

    return code.token;
  }

  async function decide(
    userId: string,
    body: DecideOauthAuthorizationBody,
  ): Promise<OauthRedirectResponse> {
    const { request } = body;
    await loadClient(request);
    const checked = check(request);

    if ("error" in checked) return { redirectUrl: answer(request, checked) };
    if (body.decision === "deny")
      return { redirectUrl: answer(request, { error: "access_denied" }) };

    const code = await approve(userId, body.merchantId, request, checked.scopes);
    return { redirectUrl: answer(request, { code }) };
  }

  return { inspect, decide };
}
