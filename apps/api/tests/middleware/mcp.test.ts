import { mcpContract } from "@atlas/contract";
import { hashSecretToken } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import Fastify from "fastify";
import { beforeEach, expect, it, vi } from "vitest";
import { createMcpResource, type SessionCookies } from "../../src/http/index.js";
import { createRateLimitMiddleware, registerMiddleware } from "../../src/middleware/index.js";
import type { McpPrincipal } from "../../src/modules/auth/identity/index.js";
import { requireMerchantActor } from "../../src/modules/merchants/access/index.js";
import { apiErrorHandler } from "../../src/plugins/errors.js";

const mocks = vi.hoisted(() => ({ findAccess: vi.fn(), findMerchant: vi.fn() }));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveOauthAccess: mocks.findAccess,
  findMerchantForUser: mocks.findMerchant,
}));

const id = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const merchantId = "00000000-0000-4000-8000-000000000003";
const token = `mcp_${"t".repeat(43)}`;
const bearer = { authorization: `Bearer ${token}` };
const challenge =
  'Bearer resource_metadata="https://api.example.test/.well-known/oauth-protected-resource/mcp", scope="accounts:read"';
const access = {
  grant: {
    id,
    client_id: id,
    merchant_id: merchantId,
    user_id: userId,
    scopes: ["accounts:read"],
  },
  expires_at: new Date("2099-01-01"),
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findAccess.mockResolvedValue(access);
  mocks.findMerchant.mockResolvedValue({ membership_role: "viewer" });
});

function fixture(capacity = 100) {
  const consumed: string[] = [];
  const limiter = new MemoryRateLimiter({
    rule: { capacity, refillPerSecond: 1 },
    clock: { now: () => 0 },
  });
  const authenticateSession = vi.fn();
  const readCookie = vi.fn(() => "s".repeat(43));
  const app = Fastify();
  app.setErrorHandler(apiErrorHandler);
  registerMiddleware(app, {
    db: {} as DatabaseClient,
    sessions: { authenticate: authenticateSession },
    sessionCookies: { read: readCookie } as unknown as SessionCookies,
    apiKeyHasher: { hash: vi.fn() },
    mcp: createMcpResource("https://api.example.test"),
    merchantRateLimit: createRateLimitMiddleware({
      limiter: {
        consume: (key) => {
          consumed.push(key);
          return limiter.consume(key);
        },
      },
      keySecret: Buffer.alloc(32, 9),
    }),
  });
  app.post("/mcp", { config: mcpContract.transport.config }, async (request) => request.auth);

  const call = (headers: Record<string, string>) =>
    app.inject({ method: "POST", url: "/mcp", headers });
  return { call, consumed, authenticateSession, readCookie };
}

it("takes the user, merchant and role from the grant", async () => {
  const f = fixture();
  const response = await f.call(bearer);

  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({
    principal: { kind: "mcp_token", grant: access.grant },
    merchant: { merchantId, role: "viewer" },
  });
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(mocks.findAccess).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
    token_hash: Buffer.from(hashSecretToken(token), "hex"),
    resource: "https://api.example.test/mcp",
  });
  expect(mocks.findMerchant).toHaveBeenCalledWith(expect.anything(), merchantId, userId);
});

it.each([
  ["no credentials", {}],
  ["a session cookie", { cookie: "software_session=signed-in" }],
])("asks for a token when the request has %s", async (_name, headers) => {
  const f = fixture();
  const response = await f.call(headers);

  expect(response.statusCode).toBe(401);
  expect(response.headers["www-authenticate"]).toBe(challenge);
  expect(f.readCookie).not.toHaveBeenCalled();
});

it.each([
  ["an unknown token", bearer, () => mocks.findAccess.mockResolvedValue(undefined)],
  ["a former member", bearer, () => mocks.findMerchant.mockResolvedValue(undefined)],
  ["an oversized token", { authorization: `Bearer ${"t".repeat(300)}` }, () => undefined],
])("refuses %s without trying a session", async (_name, headers, arrange) => {
  arrange();
  const f = fixture();
  const response = await f.call(headers);

  expect(response.statusCode).toBe(401);
  expect(response.headers["www-authenticate"]).toBe(`${challenge}, error="invalid_token"`);
  expect(f.authenticateSession).not.toHaveBeenCalled();
  expect(f.consumed).toEqual([]);
});

it("limits MCP calls with a budget separate from the merchant's API budget", async () => {
  const f = fixture(1);

  expect((await f.call(bearer)).statusCode).toBe(200);
  expect((await f.call(bearer)).statusCode).toBe(429);
  expect(f.consumed[0]).toMatch(/^mcp:merchant:/);
});

it("keeps every other merchant service closed to MCP tokens", () => {
  const principal: McpPrincipal = { kind: "mcp_token", ...access };

  expect(() => requireMerchantActor({ principal, merchant: { merchantId } })).toThrow(
    "Merchant access is required.",
  );
});
