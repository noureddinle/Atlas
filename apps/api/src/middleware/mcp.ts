import { McpReadScopeSchema, SecretTokenSchema } from "@atlas/contract";
import { hashSecretToken } from "@atlas/crypto";
import { type DatabaseClient, findActiveOauthAccess } from "@atlas/db";
import type { McpResource } from "../http/index.js";
import type { McpPrincipal } from "../modules/auth/identity/index.js";

/** Finds the grant behind an access token, if the token was issued for this MCP server. */
export async function authenticateMcpToken(
  db: DatabaseClient,
  resource: McpResource,
  token: string,
): Promise<McpPrincipal | undefined> {
  const parsed = SecretTokenSchema.safeParse(token);
  if (!parsed.success) return undefined;

  const access = await findActiveOauthAccess(db, {
    token_hash: Buffer.from(hashSecretToken(parsed.data), "hex"),
    resource: resource.url,
  });

  return access && { kind: "mcp_token", ...access };
}

/** Tells an MCP client where to get a token, and whether the one it sent was refused. */
export function mcpChallenge(resource: McpResource, tokenSent: boolean): string {
  const scope = McpReadScopeSchema.options.join(" ");
  const challenge = `Bearer resource_metadata="${resource.metadataUrl}", scope="${scope}"`;

  return tokenSent ? `${challenge}, error="invalid_token"` : challenge;
}
