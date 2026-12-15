import { randomUUID } from "node:crypto";
import { getConfig } from "@atlas/config";
import {
  McpListAccountsOutputSchema,
  OauthAuthorizationResponseSchema,
  OauthRedirectResponseSchema,
} from "@atlas/contract";
import { createSecretToken } from "@atlas/crypto";
import {
  createOauthClient,
  findPlatformLedgerAccount,
  listAccounts,
  postLedgerTransaction,
  provisionWallet,
  withTransaction,
} from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import {
  Client,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type OAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../apps/api/src/app/index.js";
import { createIsolatedPostgres } from "../../../apps/api/tests/support/postgres.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const API_ORIGIN = "https://api.example.invalid";
const WEB_ORIGIN = "https://web.example.invalid";

vi.mock("../../../apps/api/src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../apps/api/src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(new Error("MCP clients must not enqueue work"));
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)("MCP connection with the official client and PostgreSQL", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "mcp_connection",
  );
  const { db } = postgres;
  const merchantId = randomUUID();
  const otherMerchantId = randomUUID();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let origin: string;
  let providerId: number;

  beforeAll(async () => {
    await postgres.start();
    const limiter = () =>
      new MemoryRateLimiter({ rule: { capacity: 10_000, refillPerSecond: 10_000 } });
    app = await buildApp({
      db,
      logger: false,
      config: getConfig({
        DATABASE_URL: postgres.databaseUrl,
        AI_SERVICE_URL: "http://127.0.0.1:1",
        AI_SERVICE_SECRET: "synthetic-chat-internal-secret-value",
        CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        API_KEY_PEPPER: "b".repeat(64),
        WEB_ORIGIN,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
      authRateLimiter: limiter(),
      callbackRateLimiter: limiter(),
      merchantRateLimiter: limiter(),
      apiKeyRateLimiter: limiter(),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: API_ORIGIN,
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
    });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });

    const provider = await db
      .insertInto("payment_providers")
      .values({ code: "mcp_fixture", name: "Synthetic MCP fixture provider", active: true })
      .returning("id")
      .executeTakeFirstOrThrow();
    providerId = provider.id;
    await createMerchant(merchantId, 10_000n);
    await createMerchant(otherMerchantId, 99_000n);
  }, 30_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await postgres.close();
    }
  }, 30_000);

  async function createMerchant(id: string, balance: bigint) {
    await db
      .insertInto("merchants")
      .values({
        id,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "MCP fixture",
        display_name: "MCP fixture",
        ae_number: `AE-${id}`,
      })
      .execute();
    await withTransaction(db, async (trx) => {
      const scope = { merchant_id: id, payment_provider_id: providerId };
      await trx
        .insertInto("provider_accounts")
        .values({ ...scope, active: true, external_merchant_id: randomUUID() })
        .execute();
      await trx
        .insertInto("merchant_verifications")
        .values({
          ...scope,
          method: "provider_kyc",
          status: "verified",
          level: "level_1",
          provider_reference: randomUUID(),
        })
        .execute();
      const wallet = await provisionWallet(trx, { ...scope, currency: "MAD" });
      const counter = await findPlatformLedgerAccount(trx, {
        currency: "MAD",
        account_type: "adjustments",
      });
      if (!wallet || !counter) throw new Error("Expected fixture ledger accounts");
      const entry = { amount_minor: balance, currency: "MAD" } as const;
      await postLedgerTransaction(trx, {
        merchant_id: id,
        actor: { kind: "system", name: "api" },
        type: "adjustment",
        idempotency_key: randomUUID(),
        reason: "test.synthetic_opening_balance",
        entries: [
          { ...entry, account_id: counter.id, direction: "debit" },
          { ...entry, account_id: wallet.accounts.available.id, direction: "credit" },
        ],
      });
    });
  }

  /** A signed-in user who belongs to both merchants, so only consent separates them. */
  async function createUser() {
    const userId = randomUUID();
    const session = createSecretToken("session");
    await db
      .insertInto("users")
      .values({
        id: userId,
        email: `${userId}@fixture.invalid`,
        full_name: "Synthetic user",
        password_hash: "synthetic",
        email_verified_at: sql<Date>`statement_timestamp()`,
      })
      .execute();
    await db
      .insertInto("merchant_members")
      .values(
        [merchantId, otherMerchantId].map((merchant_id) => ({
          merchant_id,
          user_id: userId,
          role: "viewer" as const,
        })),
      )
      .execute();
    await db
      .insertInto("auth_sessions")
      .values({
        user_id: userId,
        token_hash: Buffer.from(session.hash, "hex"),
        idle_expires_at: sql<Date>`statement_timestamp() + interval '1 hour'`,
        expires_at: sql<Date>`statement_timestamp() + interval '2 hours'`,
      })
      .execute();
    return { userId, headers: { authorization: `Bearer ${session.token}` } };
  }

  type User = Awaited<ReturnType<typeof createUser>>;

  /** A desktop app that knows only the server's URL and its own client ID. */
  async function createDevice() {
    const { id: clientId } = await withTransaction(db, (trx) =>
      createOauthClient(trx, {
        name: "Desktop client",
        redirect_uris: ["http://127.0.0.1/callback"],
      }),
    );
    const redirectUrl = "http://127.0.0.1:51234/callback";
    const saved: {
      discovery?: OAuthDiscoveryState;
      verifier?: string;
      signInUrl?: URL;
      tokens?: OAuthTokens;
    } = {};
    const authProvider: OAuthClientProvider = {
      redirectUrl,
      clientMetadata: { redirect_uris: [redirectUrl] },
      state: () => "client-state",
      clientInformation: () => ({ client_id: clientId }),
      discoveryState: () => saved.discovery,
      saveDiscoveryState: (discovery) => {
        saved.discovery = discovery;
      },
      tokens: () => saved.tokens,
      saveTokens: (tokens) => {
        saved.tokens = tokens;
      },
      codeVerifier: () => saved.verifier ?? "",
      saveCodeVerifier: (verifier) => {
        saved.verifier = verifier;
      },
      redirectToAuthorization: (url) => {
        saved.signInUrl = url;
      },
      invalidateCredentials: () => {
        delete saved.tokens;
      },
    };

    function connect() {
      const client = new Client({ name: "test", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${API_ORIGIN}/mcp`), {
        authProvider,
        fetch: (url, init) => fetch(String(url).replace(API_ORIGIN, origin), init),
      });
      return { client, transport, connected: client.connect(transport) };
    }

    /** Connecting without a token makes the client discover the server and open the browser. */
    async function startSignIn() {
      const { transport, connected } = connect();
      await expect(connected).rejects.toBeInstanceOf(UnauthorizedError);
      if (!saved.signInUrl) throw new Error("The client did not open the browser");
      return { transport, signInUrl: saved.signInUrl };
    }

    async function signIn(user: User) {
      const { transport, signInUrl } = await startSignIn();
      const returned = await answerConsent(user, signInUrl, "approve");
      await transport.finishAuth(returned.searchParams);
      const { client, connected } = connect();
      await connected;
      return client;
    }

    return { clientId, saved, startSignIn, signIn };
  }

  /** Does what the web app's consent page does, and returns where it sends the user. */
  async function answerConsent(user: User, signInUrl: URL, decision: "approve" | "deny") {
    expect(signInUrl.origin).toBe(WEB_ORIGIN);
    const request = Object.fromEntries(signInUrl.searchParams);
    const url = "/v1/oauth/authorization";

    const shown = await app.inject({ url, query: request, headers: user.headers });
    expect(OauthAuthorizationResponseSchema.parse(shown.json())).toMatchObject({
      outcome: "consent",
      client: { name: "Desktop client" },
    });

    const answer = { decision, request, ...(decision === "approve" ? { merchantId } : {}) };
    const decided = await app.inject({
      method: "POST",
      url,
      headers: user.headers,
      payload: answer,
    });
    return new URL(OauthRedirectResponseSchema.parse(decided.json()).redirectUrl);
  }

  function postForm(path: string, form: Record<string, string>) {
    return fetch(`${origin}${path}`, { method: "POST", body: new URLSearchParams(form) });
  }

  async function auditActions(user: User) {
    const rows = await db
      .selectFrom("audit_logs")
      .innerJoin("oauth_grants", (join) =>
        join.on("audit_logs.target", "=", sql<string>`'oauth_grant:' || oauth_grants.id`),
      )
      .select("audit_logs.action")
      .where("oauth_grants.user_id", "=", user.userId)
      .orderBy("audit_logs.id")
      .execute();
    return rows.map((row) => row.action);
  }

  it("signs in, reads only the approved merchant and refreshes by itself", async () => {
    const user = await createUser();
    const device = await createDevice();
    const client = await device.signIn(user);

    const listed = await client.callTool({ name: "list_accounts", arguments: {} });
    const { items } = McpListAccountsOutputSchema.parse(listed.structuredContent);
    expect(items).toHaveLength(1);

    const readBalance = () =>
      client.callTool({ name: "get_account_balance", arguments: { accountId: items[0]?.id } });
    expect((await readBalance()).structuredContent).toMatchObject({
      balance: { availableMinor: "10000" },
    });

    const other = await listAccounts(db, { merchant_id: otherMerchantId, limit: 1 });
    const refused = await client.callTool({
      name: "get_account_balance",
      arguments: { accountId: other.items[0]?.id },
    });
    expect(refused).toMatchObject({ isError: true, content: [{ text: "Account not found." }] });

    const first = device.saved.tokens;
    await db
      .updateTable("oauth_access_tokens")
      .set({
        created_at: sql<Date>`created_at - interval '2 hours'`,
        expires_at: sql<Date>`expires_at - interval '2 hours'`,
      })
      .where("client_id", "=", device.clientId)
      .execute();
    expect((await readBalance()).structuredContent).toBeDefined();
    expect(device.saved.tokens?.refresh_token).not.toBe(first?.refresh_token);
    expect(await auditActions(user)).toEqual(["oauth_grant.approved"]);
  });

  it("gives the client nothing when the user says no", async () => {
    const user = await createUser();
    const device = await createDevice();
    const { transport, signInUrl } = await device.startSignIn();

    const returned = await answerConsent(user, signInUrl, "deny");
    expect(returned.searchParams.get("error")).toBe("access_denied");
    await expect(transport.finishAuth(returned.searchParams)).rejects.toThrow("access_denied");
    expect(device.saved.tokens).toBeUndefined();
    expect(await auditActions(user)).toEqual([]);
  });

  it("accepts a code once, even when copies arrive together", async () => {
    const user = await createUser();
    const device = await createDevice();
    const { signInUrl } = await device.startSignIn();
    const returned = await answerConsent(user, signInUrl, "approve");
    const form = {
      grant_type: "authorization_code",
      client_id: device.clientId,
      code: returned.searchParams.get("code") ?? "",
      code_verifier: device.saved.verifier ?? "",
    };

    const responses = await Promise.all([1, 2, 3, 4].map(() => postForm("/oauth/token", form)));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400, 400, 400]);
    expect(await auditActions(user)).toEqual([
      "oauth_grant.approved",
      "oauth_grant.replay_detected",
    ]);
  });

  it.each<[string, (device: { clientId: string; tokens: OAuthTokens }, user: User) => unknown]>([
    [
      "its old refresh token is used again",
      async ({ clientId, tokens }) => {
        const form = {
          grant_type: "refresh_token",
          client_id: clientId,
          refresh_token: tokens.refresh_token ?? "",
        };
        expect((await postForm("/oauth/token", form)).status).toBe(200);
        expect((await postForm("/oauth/token", form)).status).toBe(400);
      },
    ],
    [
      "it revokes its token",
      ({ clientId, tokens }) =>
        postForm("/oauth/revoke", { client_id: clientId, token: tokens.access_token }),
    ],
    [
      "the user leaves the merchant",
      (_device, user) =>
        db
          .deleteFrom("merchant_members")
          .where("merchant_id", "=", merchantId)
          .where("user_id", "=", user.userId)
          .execute(),
    ],
    [
      "the user changes their password",
      (_device, user) =>
        db
          .updateTable("users")
          .set({ password_changed_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", user.userId)
          .execute(),
    ],
    [
      "the client is disabled",
      ({ clientId }) =>
        db
          .updateTable("oauth_clients")
          .set({ disabled_at: sql<Date>`statement_timestamp()` })
          .where("id", "=", clientId)
          .execute(),
    ],
  ])("makes the client sign in again when %s", async (_name, end) => {
    const user = await createUser();
    const device = await createDevice();
    const client = await device.signIn(user);
    const { tokens } = device.saved;
    if (!tokens) throw new Error("Expected the client to hold tokens");
    await client.listTools();

    delete device.saved.signInUrl;
    await end({ clientId: device.clientId, tokens }, user);

    await expect(client.listTools()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(device.saved.signInUrl).toBeInstanceOf(URL);
  });
});
