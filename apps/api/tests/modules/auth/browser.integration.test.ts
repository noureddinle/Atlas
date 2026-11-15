import { randomUUID } from "node:crypto";
import { type ClientRequest, get, type IncomingMessage } from "node:http";
import { getConfig } from "@software/config";
import { BrowserSessionResponseSchema, PaymentStreamEventSchema } from "@software/contract";
import { hashSecretToken, PasswordHasher } from "@software/crypto";
import {
  claimPaymentForProcessing,
  createPayment,
  provisionPaymentProviderReceivableAccount,
  provisionWallet,
} from "@software/db";
import { MemoryRateLimiter } from "@software/infra";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../src/app/index.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

const adminUrl = process.env.AUTH_TEST_ADMIN_DATABASE_URL;
vi.mock("../../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "send").mockRejectedValue(
        new Error("Authentication must not enqueue payment work"),
      );
      return queue;
    }),
  };
});

describe.skipIf(!adminUrl)("browser sessions with PostgreSQL and the full API", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "browser_auth",
  );
  const { db } = postgres;
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const merchantId = randomUUID();
  const webOrigin = "https://web.example.invalid";
  const email = `${userId}@example.invalid`;
  const otherEmail = `${otherUserId}@example.invalid`;
  const password = "synthetic-cookie-session-password";
  const actor = { kind: "system", name: "api" } as const;
  const scope = { merchant_id: merchantId, mode: "test" as const };
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let origin: string;
  let walletId: string;
  let browser: { cookie: string; token: string; sessionId: string; csrfToken: string };

  beforeAll(async () => {
    await postgres.start();
    const hash = await new PasswordHasher().hash(password);
    for (const id of [userId, otherUserId])
      await db
        .insertInto("users")
        .values({
          id,
          email: `${id}@example.invalid`,
          password_hash: hash,
          full_name: "Synthetic browser user",
          email_verified_at: sql<Date>`statement_timestamp()`,
        })
        .execute();
    await db
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Browser auth fixture",
        display_name: "Browser auth fixture",
        ae_number: `AE-${merchantId}`,
      })
      .execute();
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: userId, role: "owner" })
      .execute();
    const provider = await db
      .insertInto("payment_providers")
      .values({
        code: `auth_${randomUUID().replaceAll("-", "")}`,
        name: "Synthetic auth provider",
        active: true,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("provider_accounts")
      .values({
        ...scope,
        payment_provider_id: provider.id,
        external_merchant_id: randomUUID(),
        active: true,
      })
      .execute();
    await db
      .insertInto("merchant_verifications")
      .values({
        ...scope,
        payment_provider_id: provider.id,
        method: "provider_kyc",
        provider_reference: randomUUID(),
        status: "verified",
        level: "level_1",
      })
      .execute();
    const wallet = await db
      .transaction()
      .execute((trx) =>
        provisionWallet(trx, { ...scope, payment_provider_id: provider.id, currency: "MAD" }),
      );
    if (!wallet) throw new Error("Missing fixture wallet");
    walletId = wallet.wallet.id;
    await db.transaction().execute((trx) =>
      provisionPaymentProviderReceivableAccount(trx, {
        payment_provider_id: provider.id,
        mode: "test",
        currency: "MAD",
        actor,
      }),
    );
    app = await buildApp({
      db,
      logger: false,
      config: getConfig({
        DATABASE_URL: postgres.databaseUrl,
        AI_SERVICE_URL: "http://127.0.0.1:1",
        AI_SERVICE_SECRET: "synthetic-cookie-auth-internal-secret",
        ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
        BLIND_INDEX_KEY: "d".repeat(64),
        ENCRYPTION_KEY: "a".repeat(64),
        API_KEY_PEPPER: "b".repeat(64),
        CRYPTO_KEY_PROVIDER: "local",
        WEB_ORIGIN: webOrigin,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
        AUTH_SESSION_IDLE_TTL_SECONDS: "600",
        AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "3600",
      }),
      authRateLimiter: new MemoryRateLimiter({
        rule: { capacity: 10_000, refillPerSecond: 10_000 },
      }),
      checkoutConfig: {
        CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
        API_PUBLIC_ORIGIN: "https://api.example.invalid",
      },
      paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
    });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });
  }, 30_000);

  async function login(previousCookie?: string, accountEmail = email) {
    if (!app) throw new Error("Missing fixture app");
    return app.inject({
      method: "POST",
      url: "/v1/auth/browser/login",
      headers: { origin: webOrigin, ...(previousCookie ? { cookie: previousCookie } : {}) },
      payload: { email: accountEmail, password },
    });
  }
  function responseSession(response: Awaited<ReturnType<typeof login>>) {
    expect(response.statusCode).toBe(200);
    const snapshot = BrowserSessionResponseSchema.parse(response.json());
    const raw = response.headers["set-cookie"];
    const setCookie = Array.isArray(raw) ? raw[0] : raw;
    if (typeof setCookie !== "string") throw new Error("Missing session cookie");
    const cookie = setCookie.split(";")[0] ?? "";
    return {
      cookie,
      token: cookie.slice(cookie.indexOf("=") + 1),
      sessionId: snapshot.session.id,
      csrfToken: snapshot.csrfToken,
    };
  }
  const headers = () => ({
    cookie: browser.cookie,
    origin: webOrigin,
    "x-session-id": browser.sessionId,
    "x-csrf-token": browser.csrfToken,
  });
  beforeEach(async () => {
    browser = responseSession(await login());
  });
  afterAll(async () => {
    const errors: unknown[] = [];
    for (const close of [() => app?.close(), () => postgres.close()])
      try {
        await close();
      } catch (error) {
        errors.push(error);
      }
    if (errors.length)
      throw new AggregateError(errors, "Browser authentication fixture cleanup failed");
  }, 30_000);

  it("issues an HttpOnly host-only cookie, stores only its hash and applies configured expiry", async () => {
    const response = await login();
    const session = responseSession(response);
    expect(response.headers["set-cookie"]).toMatch(/HttpOnly/i);
    expect(response.headers["set-cookie"]).toMatch(/Path=\//i);
    expect(response.headers["set-cookie"]).toMatch(/SameSite=Lax/i);
    expect(response.headers["set-cookie"]).not.toMatch(/Domain=/i);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.body).not.toContain(session.token);
    expect(response.json()).not.toHaveProperty("token");
    const stored = await db
      .selectFrom("auth_sessions")
      .selectAll()
      .where("id", "=", session.sessionId)
      .executeTakeFirstOrThrow();
    expect(stored.token_hash.toString("hex")).toBe(hashSecretToken(session.token));
    expect(stored.expires_at.getTime() - stored.created_at.getTime()).toBe(3_600_000);
    expect(stored.idle_expires_at.getTime() - stored.created_at.getTime()).toBe(600_000);
  });

  it("restores metadata and CSRF proof from the cookie after a reload", async () => {
    const response = await app?.inject({
      url: "/v1/auth/browser/session",
      headers: { cookie: browser.cookie },
    });
    expect(response?.statusCode).toBe(200);
    expect(response?.json()).toMatchObject({
      user: { id: userId },
      session: { id: browser.sessionId },
      csrfToken: browser.csrfToken,
    });
    expect(response?.json()).not.toHaveProperty("token");
    expect(response?.headers["cache-control"]).toContain("no-store");
  });

  it("keeps explicit bearer clients compatible and independent of browser cookies", async () => {
    const loginResponse = await app?.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email, password },
    });
    expect(loginResponse?.statusCode).toBe(200);
    expect(loginResponse?.headers["set-cookie"]).toBeUndefined();
    const response = await app?.inject({
      url: "/v1/auth/session",
      headers: { authorization: `Bearer ${loginResponse?.json().token}` },
    });
    expect(response?.statusCode).toBe(200);
    expect(response?.json()).toHaveProperty("user.id", userId);
  });

  it.each([undefined, "null", "https://evil.example.invalid"])(
    "rejects browser login origin %s without creating a session",
    async (origin) => {
      const before = await db
        .selectFrom("auth_sessions")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const response = await app?.inject({
        method: "POST",
        url: "/v1/auth/browser/login",
        headers: origin ? { origin } : {},
        payload: { email, password },
      });
      expect(response?.statusCode).toBe(403);
      expect(response?.headers["set-cookie"]).toBeUndefined();
      const after = await db
        .selectFrom("auth_sessions")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      expect(after.count).toBe(before.count);
    },
  );

  it.each(["missing", "forged", "foreign_origin"])(
    "rejects %s CSRF protection without revoking the session",
    async (failure) => {
      const requestHeaders: Record<string, string> = headers();
      if (failure === "missing") delete requestHeaders["x-csrf-token"];
      if (failure === "forged") requestHeaders["x-csrf-token"] = "z".repeat(43);
      if (failure === "foreign_origin") requestHeaders.origin = "https://evil.example.invalid";
      const response = await app?.inject({
        method: "POST",
        url: "/v1/auth/logout",
        headers: requestHeaders,
        payload: {},
      });
      expect(response?.statusCode).toBe(403);
      expect(response?.headers["set-cookie"]).toBeUndefined();
      const stored = await db
        .selectFrom("auth_sessions")
        .select("revoked_at")
        .where("id", "=", browser.sessionId)
        .executeTakeFirstOrThrow();
      expect(stored.revoked_at).toBeNull();
    },
  );

  it("replaces the previous browser session atomically even when switching accounts", async () => {
    const next = responseSession(await login(browser.cookie, otherEmail));
    const old = await db
      .selectFrom("auth_sessions")
      .select("revoked_at")
      .where("id", "=", browser.sessionId)
      .executeTakeFirstOrThrow();
    expect(old.revoked_at).toBeInstanceOf(Date);
    expect(
      (await app?.inject({ url: "/v1/auth/browser/session", headers: { cookie: browser.cookie } }))
        ?.statusCode,
    ).toBe(401);
    const restored = await app?.inject({
      url: "/v1/auth/browser/session",
      headers: { cookie: next.cookie },
    });
    expect(restored?.json()).toHaveProperty("user.id", otherUserId);
    const stale = await app?.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { ...headers(), cookie: next.cookie },
      payload: {},
    });
    expect(stale?.statusCode).toBe(401);
    const stored = await db
      .selectFrom("auth_sessions")
      .select("revoked_at")
      .where("id", "=", next.sessionId)
      .executeTakeFirstOrThrow();
    expect(stored.revoked_at).toBeNull();
  });

  it("logs out, clears the same cookie scope and rejects the old credential", async () => {
    const response = await app?.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: headers(),
      payload: {},
    });
    expect(response?.statusCode).toBe(202);
    expect(response?.headers["set-cookie"]).toMatch(/software_session=;/);
    expect(response?.headers["set-cookie"]).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect(
      (await app?.inject({ url: "/v1/auth/browser/session", headers: { cookie: browser.cookie } }))
        ?.statusCode,
    ).toBe(401);
  });

  it("supports credentialed preflight only for the configured web origin", async () => {
    const response = await app?.inject({
      method: "OPTIONS",
      url: "/v1/auth/logout",
      headers: {
        origin: webOrigin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type,x-csrf-token,x-session-id",
      },
    });
    expect(response?.headers["access-control-allow-origin"]).toBe(webOrigin);
    expect(response?.headers["access-control-allow-credentials"]).toBe("true");
    const denied = await app?.inject({
      method: "OPTIONS",
      url: "/v1/auth/logout",
      headers: { origin: "https://evil.example.invalid", "access-control-request-method": "POST" },
    });
    expect(denied?.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("opens payment SSE with a cookie and rechecks revocation before the next snapshot", async () => {
    const { payment } = await db.transaction().execute((trx) =>
      createPayment(trx, {
        ...scope,
        wallet_id: walletId,
        amount_minor: 500n,
        currency: "MAD",
        idempotency_key: randomUUID(),
        actor,
      }),
    );
    let request: ClientRequest | undefined;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      request = get(
        `${origin}/v1/merchants/${merchantId}/test/payments/${payment.id}/stream`,
        { headers: headers(), agent: false },
        resolve,
      );
      request.once("error", reject);
      request.setTimeout(10_000, () => request?.destroy(new Error("Synthetic SSE timeout")));
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    const reader = response[Symbol.asyncIterator]();
    let buffer = "";
    const decoder = new TextDecoder();
    async function next() {
      while (true) {
        const end = buffer.indexOf("\n\n");
        if (end >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = block.split("\n").find((line) => line.startsWith("data: "));
          if (data) return PaymentStreamEventSchema.parse(JSON.parse(data.slice(6)));
          continue;
        }
        const chunk = await reader.next();
        if (chunk.done) return null;
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    }
    try {
      expect(await next()).toMatchObject({
        type: "payment.snapshot",
        data: { payment: { id: payment.id } },
      });
      await app?.inject({
        method: "POST",
        url: "/v1/auth/logout",
        headers: headers(),
        payload: {},
      });
      await db
        .transaction()
        .execute((trx) =>
          claimPaymentForProcessing(trx, { ...scope, payment_id: payment.id, actor }),
        );
      expect(await next()).toEqual({
        type: "payment.stream.error",
        data: { code: "access_denied" },
      });
      expect(await next()).toBeNull();
    } finally {
      request?.destroy();
      response.destroy();
      await reader.return?.().catch(() => undefined);
    }
  });

  it("logout everywhere revokes other sessions and clears the current cookie", async () => {
    const other = responseSession(await login());
    const response = await app?.inject({
      method: "POST",
      url: "/v1/auth/logout-all",
      headers: headers(),
      payload: {},
    });
    expect(response?.statusCode).toBe(202);
    expect(response?.headers["set-cookie"]).toMatch(/Expires=Thu, 01 Jan 1970/i);
    for (const cookie of [browser.cookie, other.cookie]) {
      expect(
        (await app?.inject({ url: "/v1/auth/browser/session", headers: { cookie } }))?.statusCode,
      ).toBe(401);
    }
  });

  it("password changes revoke every session and clear the browser cookie", async () => {
    const response = await app?.inject({
      method: "POST",
      url: "/v1/auth/password/change",
      headers: headers(),
      payload: { currentPassword: password, newPassword: "replacement-cookie-session-password" },
    });
    expect(response?.statusCode).toBe(202);
    expect(response?.headers["set-cookie"]).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect(
      (await app?.inject({ url: "/v1/auth/browser/session", headers: { cookie: browser.cookie } }))
        ?.statusCode,
    ).toBe(401);
  });
});
