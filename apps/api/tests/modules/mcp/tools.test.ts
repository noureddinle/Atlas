import type { AddressInfo } from "node:net";
import { McpResourceMetadataSchema } from "@atlas/contract";
import type { DatabaseClient } from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpResource } from "../../../src/http/index.js";
import { createRateLimitMiddleware, registerMiddleware } from "../../../src/middleware/index.js";
import { createAccountsReadService } from "../../../src/modules/accounts/index.js";
import { createMcpService, mcpRoutes } from "../../../src/modules/mcp/index.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";

const mocks = vi.hoisted(() => ({
  findAccess: vi.fn(),
  findMerchant: vi.fn(),
  findUser: vi.fn(),
  listAccounts: vi.fn(),
  findBalance: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveOauthAccess: mocks.findAccess,
  findMerchantForUser: mocks.findMerchant,
  findUserById: mocks.findUser,
  listAccounts: mocks.listAccounts,
  findAccountBalance: mocks.findBalance,
}));

const merchantId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const accountId = "00000000-0000-4000-8000-000000000003";
const date = new Date("2026-01-01T00:00:00Z");
const authorization = `Bearer mcp_${"t".repeat(43)}`;
const account = {
  id: accountId,
  merchant_id: merchantId,
  wallet_id: accountId,
  main_account_opening_id: null,
  kind: "main",
  name: null,
  status: "active",
  currency: "MAD",
  target_amount_minor: null,
  rib_last4: "4321",
  closed_at: null,
  created_at: date,
  updated_at: date,
};
const mcpAccount = { id: accountId, kind: "main", name: null, status: "active", currency: "MAD" };

const resource = createMcpResource("https://api.example.test");
let app: ReturnType<typeof Fastify>;

beforeEach(async () => {
  vi.resetAllMocks();
  mocks.findAccess.mockResolvedValue({
    grant: {
      id: userId,
      client_id: userId,
      merchant_id: merchantId,
      user_id: userId,
      scopes: ["accounts:read"],
    },
    expires_at: new Date("2099-01-01"),
  });
  mocks.findMerchant.mockResolvedValue({ membership_role: "viewer" });
  mocks.findUser.mockResolvedValue({ id: userId, disabled_at: null, email_verified_at: date });
  mocks.listAccounts.mockResolvedValue({ items: [account], next_cursor: accountId });
  mocks.findBalance.mockResolvedValue({
    account,
    available_minor: 12_345n,
    pending_minor: 0n,
    reserved_minor: 100n,
  });

  const db = {} as DatabaseClient;
  app = Fastify();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  registerMiddleware(app, {
    db,
    sessions: { authenticate: vi.fn() },
    apiKeyHasher: { hash: vi.fn() },
    mcp: resource,
    merchantRateLimit: createRateLimitMiddleware({
      limiter: new MemoryRateLimiter({ rule: { capacity: 100, refillPerSecond: 1 } }),
      keySecret: Buffer.alloc(32, 9),
    }),
  });
  await app.register(mcpRoutes, {
    service: createMcpService({ accounts: createAccountsReadService({ db }), resource }),
  });
});
afterEach(() => app.close());

function post(payload: object, headers: Record<string, string> = {}) {
  return app.inject({
    method: "POST",
    url: "/mcp",
    payload,
    headers: { accept: "application/json, text/event-stream", authorization, ...headers },
  });
}

// The official client checks every result against the advertised output schema.
describe.each(["2026-07-28", "legacy"] as const)("official client, protocol %s", (protocol) => {
  const errors: Error[] = [];
  let client: Client;

  beforeEach(async () => {
    errors.length = 0;
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as AddressInfo;
    client = new Client(
      { name: "test", version: "1.0.0" },
      { versionNegotiation: { mode: protocol === "legacy" ? protocol : { pin: protocol } } },
    );
    client.onerror = (error) => errors.push(error);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
        requestInit: { headers: { authorization } },
      }),
    );
  });
  afterEach(() => client.close());

  it("lists both tools as read-only", async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint])).toEqual([
      ["list_accounts", true],
      ["get_account_balance", true],
    ]);
    expect(errors).toEqual([]);
  });

  it("lists the granted merchant's accounts without private fields", async () => {
    const result = await client.callTool({ name: "list_accounts", arguments: { kind: "main" } });

    expect(result.structuredContent).toEqual({ items: [mcpAccount], nextCursor: accountId });
    expect(mocks.listAccounts).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      merchant_id: merchantId,
      kind: "main",
      limit: 20,
    });
  });

  it("reads one account's balance", async () => {
    const result = await client.callTool({
      name: "get_account_balance",
      arguments: { accountId },
    });

    expect(result.structuredContent).toEqual({
      account: mcpAccount,
      balance: { availableMinor: "12345", pendingMinor: "0", reservedMinor: "100" },
    });
    expect(mocks.findBalance).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      merchant_id: merchantId,
      account_id: accountId,
    });
  });

  it.each([
    ["an unknown account", () => mocks.findBalance.mockResolvedValue(undefined), "not found"],
    [
      "an internal error",
      () => mocks.findBalance.mockRejectedValue(new Error("db host")),
      "failed",
    ],
    ["a disabled user", () => mocks.findUser.mockResolvedValue(undefined), "Authentication failed"],
  ])("explains %s without leaking details", async (_name, arrange, message) => {
    arrange();
    const result = await client.callTool({
      name: "get_account_balance",
      arguments: { accountId },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(message);
    expect(JSON.stringify(result)).not.toContain("db host");
  });
});

it("refuses a grant without the scope", async () => {
  const access = await mocks.findAccess();
  mocks.findAccess.mockResolvedValue({ ...access, grant: { ...access.grant, scopes: [] } });
  const response = await post({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "list_accounts", arguments: {} },
  });

  expect(response.body).toContain("was not given access");
  expect(mocks.listAccounts).not.toHaveBeenCalled();
});

describe("transport", () => {
  const message = { jsonrpc: "2.0", id: 1, method: "tools/list" };

  it("keeps responses out of caches", async () => {
    const response = await post(message);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("refuses batches, which would pass the rate limit as one request", async () => {
    expect((await post([message, message])).statusCode).toBe(400);
  });

  it("refuses web pages", async () => {
    expect((await post(message, { origin: "https://evil.example" })).statusCode).toBe(403);
  });

  it.each(["GET", "DELETE"] as const)("answers %s with 405", async (method) => {
    const response = await app.inject({ method, url: "/mcp" });
    expect(response.statusCode).toBe(405);
    expect(response.headers.allow).toBe("POST");
  });

  it("publishes where to get a token", async () => {
    const response = await app.inject("/.well-known/oauth-protected-resource/mcp");
    expect(McpResourceMetadataSchema.parse(response.json())).toMatchObject({
      resource: "https://api.example.test/mcp",
      authorization_servers: ["https://api.example.test"],
    });
  });
});
