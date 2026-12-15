import { McpReadScopeSchema, type OauthServerMetadata, oauthContract } from "@atlas/contract";
import type { DatabaseClient } from "@atlas/db";
import type { McpResource } from "../../http/index.js";
import { createOauthConsent } from "./consent.js";
import { createOauthTokens } from "./tokens.js";

export interface OauthServiceOptions {
  db: DatabaseClient;
  resource: McpResource;
  /** Hosts the consent page. */
  webOrigin: string;
}

export function createOauthService({ db, resource, webOrigin }: OauthServiceOptions) {
  const metadata: OauthServerMetadata = {
    issuer: resource.issuer,
    authorization_endpoint: new URL("/oauth/authorize", webOrigin).href,
    token_endpoint: new URL(oauthContract.token.url, resource.issuer).href,
    revocation_endpoint: new URL(oauthContract.revoke.url, resource.issuer).href,
    scopes_supported: McpReadScopeSchema.options,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };

  return {
    metadata,
    ...createOauthConsent({ db, resource }),
    ...createOauthTokens({ db }),
  };
}

export type OauthService = ReturnType<typeof createOauthService>;
