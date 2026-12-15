import { AuthorizationHeadersSchema, PublicCheckoutParamsSchema } from "@atlas/contract";
import { parseApiKey } from "@atlas/crypto";
import { findActiveApiKeyByHash } from "@atlas/db";
import { AppError } from "@atlas/shared";
import { authenticateMcpToken } from "./mcp.js";
import type { AuthenticateRequest, MiddlewareOptions } from "./types.js";

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export function createAuthentication({
  db,
  sessions,
  apiKeyHasher,
  checkout,
  mcp,
  sessionCookies,
}: MiddlewareOptions): AuthenticateRequest {
  return async (input, policy) => {
    if (policy.kind === "public") {
      return null;
    }

    if (policy.kind === "checkout_token") {
      const parsed = PublicCheckoutParamsSchema.safeParse(input.params);

      if (!parsed.success) {
        throw authenticationFailed();
      }

      if (!checkout) {
        throw new AppError("service_unavailable", "Checkout authentication is unavailable.");
      }

      return checkout.authenticate(parsed.data.checkoutToken);
    }

    const headers = AuthorizationHeadersSchema.safeParse(input.headers);

    if (!headers.success) {
      throw authenticationFailed();
    }

    const authorization = headers.data.authorization;

    // Handled before cookies, so a signed-in browser can never call MCP tools.
    if (policy.kind === "mcp_token") {
      if (!mcp) {
        throw new AppError("service_unavailable", "MCP authentication is unavailable.");
      }

      const principal =
        authorization && (await authenticateMcpToken(db, mcp, authorization.slice(7)));

      if (!principal) {
        throw authenticationFailed();
      }

      return principal;
    }

    if (authorization === undefined) {
      const token = sessionCookies?.read(headers.data);
      if (!token || !sessionCookies) throw authenticationFailed();
      if (!["GET", "HEAD", "OPTIONS"].includes(input.method ?? ""))
        sessionCookies.requireOrigin(headers.data);
      const identity = await sessions.authenticate(token);
      sessionCookies.verify(headers.data, identity.session.id, input.method ?? "");
      return { ...identity, kind: "session", transport: "cookie" };
    }
    const token = authorization.slice(7);

    if (token.startsWith("sk_") || token.startsWith("pk_")) {
      if (policy.kind !== "merchant" || policy.apiKeyPermission === undefined) {
        throw authenticationFailed();
      }

      const parsed = parseApiKey(token);

      if (parsed?.type !== "sk") {
        throw authenticationFailed();
      }

      const keyHash = apiKeyHasher.hash(token);

      const apiKey = await findActiveApiKeyByHash(db, {
        key_hash: keyHash,
        required_permission: policy.apiKeyPermission,
      });

      if (!apiKey) {
        throw authenticationFailed();
      }

      return {
        kind: "api_key",
        apiKey,
        keyHash,
      };
    }

    const identity = await sessions.authenticate(token);

    return {
      ...identity,
      kind: "session",
    };
  };
}
