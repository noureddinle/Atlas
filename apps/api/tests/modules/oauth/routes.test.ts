import { createHash } from "node:crypto";
import {
  DecideOauthAuthorizationBodySchema,
  OauthServerMetadataSchema,
  OauthTokenResponseSchema,
} from "@atlas/contract";
import type { DatabaseClient } from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpResource } from "../../../src/http/index.js";
import { createRateLimitMiddleware, registerMiddleware } from "../../../src/middleware/index.js";
import { createOauthService, oauthRoutes } from "../../../src/modules/oauth/index.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";

const mocks = vi.hoisted(() => ({
  committed: vi.fn(),
  findClient: vi.fn(),
  lockMerchant: vi.fn(),
  lockUser: vi.fn(),
  findMember: vi.fn(),
  approveGrant: vi.fn(),
  issueCode: vi.fn(),
  redeemCode: vi.fn(),
  rotateToken: vi.fn(),
  issueTokens: vi.fn(),
  revokeByToken: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  // Reports a commit only when the work did not throw, like a real transaction.
  withTransaction: async (_db: unknown, work: (trx: object) => Promise<unknown>) => {
    const result = await work({});
    mocks.committed();
    return result;
  },
  findActiveOauthClient: mocks.findClient,
  lockMerchantById: mocks.lockMerchant,
  lockUserForAuthorization: mocks.lockUser,
  findMerchantMember: mocks.findMember,
  approveOauthGrant: mocks.approveGrant,
  issueOauthCode: mocks.issueCode,
  redeemOauthCode: mocks.redeemCode,
  rotateOauthRefreshToken: mocks.rotateToken,
  issueOauthTokens: mocks.issueTokens,
  revokeOauthGrantByToken: mocks.revokeByToken,
  appendAuditLog: mocks.audit,
}));

const clientId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const merchantId = "00000000-0000-4000-8000-000000000003";
const grantId = "00000000-0000-4000-8000-000000000004";
const issuer = "https://api.example.test";
const resource = createMcpResource(issuer);
const redirectUri = "http://127.0.0.1:51234/callback";
const verifier = "v".repeat(43);
const digest = (value: string) => createHash("sha256").update(value).digest();

const user = { id: userId, disabled_at: null, email_verified_at: new Date() };
const grant = {
  id: grantId,
  client_id: clientId,
  merchant_id: merchantId,
  user_id: userId,
  scopes: ["accounts:read"],
};
const request = {
  response_type: "code",
  client_id: clientId,
  redirect_uri: redirectUri,
  code_challenge: digest(verifier).toString("base64url"),
  code_challenge_method: "S256",
  resource: resource.url,
  state: "client state",
};
const exchange = {
  grant_type: "authorization_code",
  client_id: clientId,
  code: "c".repeat(43),
  code_verifier: verifier,
};
const refresh = {
  grant_type: "refresh_token",
  client_id: clientId,
  refresh_token: "r".repeat(43),
};

let app: ReturnType<typeof Fastify>;

beforeEach(async () => {
  vi.resetAllMocks();
  mocks.findClient.mockResolvedValue({
    id: clientId,
    name: "Desktop client",
    redirect_uris: ["http://127.0.0.1/callback"],
  });
  mocks.lockMerchant.mockResolvedValue({ id: merchantId });
  mocks.lockUser.mockResolvedValue(user);
  mocks.findMember.mockResolvedValue({ role: "viewer" });
  mocks.approveGrant.mockResolvedValue(grant);
  mocks.redeemCode.mockResolvedValue({
    outcome: "accepted",
    grant,
    redirect_uri: redirectUri,
    resource: resource.url,
  });
  mocks.rotateToken.mockResolvedValue({ outcome: "accepted", grant, resource: resource.url });

  const db = {} as DatabaseClient;
  const rateLimit = createRateLimitMiddleware({
    limiter: new MemoryRateLimiter({ rule: { capacity: 3, refillPerSecond: 0.001 } }),
    keySecret: Buffer.alloc(32, 9),
  });
  app = Fastify();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  registerMiddleware(app, {
    db,
    sessions: { authenticate: vi.fn().mockResolvedValue({ user, session: { id: userId } }) },
    apiKeyHasher: { hash: vi.fn() },
    mcp: resource,
    rateLimit,
  });
  await app.register(oauthRoutes, {
    service: createOauthService({ db, resource, webOrigin: "https://app.example.test" }),
    rateLimit,
  });
});
afterEach(() => app.close());

const session = { authorization: `Bearer ${"s".repeat(43)}` };

function inspect(query: Record<string, string | string[]>) {
  return app.inject({ url: "/v1/oauth/authorization", query, headers: session });
}
function decide(body: object) {
  return app.inject({
    method: "POST",
    url: "/v1/oauth/authorization",
    payload: DecideOauthAuthorizationBodySchema.parse(body),
    headers: session,
  });
}
function send(url: string, form: Record<string, string> | string) {
  return app.inject({
    method: "POST",
    url,
    payload: new URLSearchParams(form).toString(),
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
}

it("describes the server, with consent on the web app and the rest on the API", async () => {
  const response = await app.inject("/.well-known/oauth-authorization-server");
  expect(OauthServerMetadataSchema.parse(response.json())).toMatchObject({
    issuer,
    authorization_endpoint: "https://app.example.test/oauth/authorize",
    token_endpoint: `${issuer}/oauth/token`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
  });
});

describe("consent", () => {
  it("requires a session", async () => {
    const response = await app.inject({
      url: "/v1/oauth/authorization",
      query: request,
      headers: {},
    });
    expect(response.statusCode).toBe(401);
  });

  it("tells the user who is asking and where they will return", async () => {
    const response = await inspect({ ...request, scope: "" });
    expect(response.json()).toEqual({
      outcome: "consent",
      client: { id: clientId, name: "Desktop client" },
      redirectHost: "127.0.0.1:51234",
      scopes: ["accounts:read"],
    });
  });

  it.each([
    ["an unknown client", () => mocks.findClient.mockResolvedValue(undefined), {}],
    ["an unregistered address", () => {}, { redirect_uri: "https://evil.example/callback" }],
  ])("never sends the user to %s", async (_name, arrange, change) => {
    arrange();
    const body = { decision: "approve", merchantId, request: { ...request, ...change } };
    for (const response of [await inspect({ ...request, ...change }), await decide(body)]) {
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("validation_error");
    }
    expect(mocks.committed).not.toHaveBeenCalled();
  });

  it.each([
    ["unsupported_response_type", { response_type: "token" }],
    ["invalid_request", { code_challenge_method: "plain" }],
    ["invalid_request", { code_challenge: "" }],
    ["invalid_target", { resource: "https://api.example.test/other" }],
    ["invalid_scope", { scope: "accounts:read payouts:write" }],
  ])("returns %s to the client for %j", async (error, change) => {
    const response = await inspect({ ...request, ...change });
    expect(response.json()).toEqual({
      outcome: "redirect",
      redirectUrl: `${redirectUri}?error=${error}&state=client+state&iss=${encodeURIComponent(issuer)}`,
    });
  });

  it("approves one merchant and returns a code whose hash alone is stored", async () => {
    const response = await decide({ decision: "approve", merchantId, request });
    const url = new URL(response.json().redirectUrl);
    expect(url.origin + url.pathname).toBe(redirectUri);
    expect(url.searchParams.get("state")).toBe("client state");
    expect(url.searchParams.get("iss")).toBe(issuer);

    expect(mocks.approveGrant).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      client_id: clientId,
      merchant_id: merchantId,
      user_id: userId,
      scopes: ["accounts:read"],
    });
    expect(mocks.issueCode).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      client_id: clientId,
      grant_id: grantId,
      redirect_uri: redirectUri,
      resource: resource.url,
      code_hash: digest(url.searchParams.get("code") ?? ""),
      pkce_s256: digest(verifier),
      ttl_seconds: 60,
    });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ action: "oauth_grant.approved", merchant_id: merchantId }),
    );
  });

  it("checks the request again when the user answers", async () => {
    const tampered = { ...request, scope: "payouts:write" };
    const response = await decide({ decision: "approve", merchantId, request: tampered });
    expect(response.json().redirectUrl).toContain("error=invalid_scope");
    expect(mocks.approveGrant).not.toHaveBeenCalled();
  });

  it("refuses a merchant the user does not belong to", async () => {
    mocks.findMember.mockResolvedValue(undefined);
    const response = await decide({ decision: "approve", merchantId, request });
    expect(response.statusCode).toBe(404);
    expect(mocks.approveGrant).not.toHaveBeenCalled();
  });

  it("tells the client when the user says no", async () => {
    const response = await decide({ decision: "deny", request });
    expect(response.json().redirectUrl).toContain("error=access_denied");
    expect(mocks.committed).not.toHaveBeenCalled();
  });
});

describe("token endpoint", () => {
  it.each([
    ["a code", { ...exchange, redirect_uri: redirectUri, resource: resource.url }],
    ["a refresh token", { ...refresh, scope: "accounts:read", resource: "" }],
  ])("exchanges %s for tokens whose hashes alone are stored", async (_name, form) => {
    const response = await send("/oauth/token", form);
    const tokens = OauthTokenResponseSchema.parse(response.json());

    expect(response.headers["cache-control"]).toBe("no-store");
    expect(tokens).toMatchObject({ expires_in: 3600, scope: "accounts:read" });
    expect(mocks.issueTokens).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      client_id: clientId,
      grant_id: grantId,
      resource: resource.url,
      access_token_hash: digest(tokens.access_token),
      access_ttl_seconds: 3600,
      refresh_token_hash: digest(tokens.refresh_token),
      refresh_ttl_seconds: 30 * 24 * 3600,
    });
  });

  it("proves the client holds the PKCE verifier", async () => {
    await send("/oauth/token", exchange);
    expect(mocks.redeemCode).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      client_id: clientId,
      code_hash: digest(exchange.code),
      pkce_s256: digest(verifier),
    });
  });

  it.each([
    ["invalid_grant", { ...exchange, redirect_uri: "http://127.0.0.1:9/callback" }],
    ["invalid_target", { ...exchange, resource: "https://api.example.test/other" }],
    ["invalid_target", { ...refresh, resource: "https://api.example.test/other" }],
    ["invalid_scope", { ...refresh, scope: "payouts:write" }],
  ])("answers %s and keeps the credential usable when %j differs", async (error, form) => {
    const response = await send("/oauth/token", form);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe(error);
    expect(mocks.issueTokens).not.toHaveBeenCalled();
    expect(mocks.committed).not.toHaveBeenCalled();
  });

  it.each([
    ["a code", mocks.redeemCode, exchange],
    ["a refresh token", mocks.rotateToken, refresh],
  ])("saves the revocation when %s is replayed", async (_name, consume, form) => {
    consume.mockResolvedValue({ outcome: "replayed", grant });
    const response = await send("/oauth/token", form);

    expect(response.json().error).toBe("invalid_grant");
    expect(mocks.issueTokens).not.toHaveBeenCalled();
    expect(mocks.committed).toHaveBeenCalledOnce();
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ action: "oauth_grant.replay_detected" }),
    );
  });

  it("refuses an expired or unknown credential without an audit entry", async () => {
    mocks.rotateToken.mockResolvedValue({ outcome: "invalid" });
    expect((await send("/oauth/token", refresh)).json().error).toBe("invalid_grant");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("refuses a disabled client", async () => {
    mocks.findClient.mockResolvedValue(undefined);
    expect((await send("/oauth/token", exchange)).json().error).toBe("invalid_client");
    expect(mocks.redeemCode).not.toHaveBeenCalled();
  });

  it.each([
    ["unsupported_grant_type", "grant_type=password"],
    ["invalid_request", "client_id=x"],
    ["invalid_request", `${new URLSearchParams(exchange)}&code=${exchange.code}`],
    ["invalid_request", `${new URLSearchParams({ ...exchange, code_verifier: "" })}`],
  ])("answers %s to a malformed form", async (error, form) => {
    const response = await send("/oauth/token", form);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe(error);
    expect(mocks.redeemCode).not.toHaveBeenCalled();
  });

  it("accepts forms only", async () => {
    const response = await app.inject({ method: "POST", url: "/oauth/token", payload: exchange });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("invalid_request");
  });

  it("limits requests in the OAuth error format", async () => {
    for (let count = 0; count < 3; count++) await send("/oauth/token", exchange);
    const response = await send("/oauth/token", exchange);
    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBeDefined();
    expect(response.json().error).toBe("temporarily_unavailable");
  });

  it("hides internal errors", async () => {
    mocks.redeemCode.mockRejectedValue(new Error("db host"));
    const response = await send("/oauth/token", exchange);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: "server_error",
      error_description: "Internal server error.",
    });
  });
});

describe("revocation", () => {
  const form = { client_id: clientId, token: "t".repeat(43), token_type_hint: "refresh_token" };

  it("ends the connection behind a token", async () => {
    mocks.revokeByToken.mockResolvedValue(grant);
    const response = await send("/oauth/revoke", form);
    expect([response.statusCode, response.json()]).toEqual([200, {}]);
    expect(mocks.revokeByToken).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      client_id: clientId,
      token_hash: digest(form.token),
    });
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ action: "oauth_grant.revoked" }),
    );
  });

  it("succeeds for an unknown token", async () => {
    expect((await send("/oauth/revoke", form)).statusCode).toBe(200);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
