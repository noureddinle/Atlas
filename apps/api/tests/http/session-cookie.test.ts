import cookie from "@fastify/cookie";
import type { DatabaseClient, Session, User } from "@software/db";
import { AppError } from "@software/shared";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionCookiePolicy, createSessionCookies } from "../../src/http/session-cookie.js";
import { createAuthentication } from "../../src/middleware/authentication.js";

const app = Fastify();
beforeAll(async () => {
  await app.register(cookie);
  await app.ready();
});
afterAll(() => app.close());
const config = {
  NODE_ENV: "test",
  AUTH_COOKIE_SAME_SITE: "lax",
  WEB_ORIGIN: "https://web.example.invalid",
  API_KEY_PEPPER: "b".repeat(64),
} as const;
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const otherId = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const token = `session_${"a".repeat(43)}`;
const identity = { user: { id: otherId } as User, session: { id: sessionId } as Session };
const authenticateSession = vi.fn().mockResolvedValue(identity);
const sessions = { authenticate: authenticateSession };
beforeEach(() => {
  authenticateSession.mockReset().mockResolvedValue(identity);
});
function fixture() {
  const browser = createSessionCookies(config, app.parseCookie.bind(app));
  const authenticate = createAuthentication({
    db: {} as DatabaseClient,
    sessions,
    apiKeyHasher: { hash: vi.fn() },
    sessionCookies: browser,
  });
  const headers = {
    cookie: `${browser.name}=${token}`,
    origin: config.WEB_ORIGIN,
    "x-session-id": sessionId,
    "x-csrf-token": browser.csrfToken(sessionId),
  };
  return { browser, authenticate, headers };
}

describe("session cookie policy", () => {
  for (const NODE_ENV of ["development", "test", "production"] as const) {
    it.each(["lax", "strict", "none"] as const)(
      `${NODE_ENV}/%s fixes secure attributes and host scope`,
      (AUTH_COOKIE_SAME_SITE) => {
        const policy = createSessionCookiePolicy({ NODE_ENV, AUTH_COOKIE_SAME_SITE });
        const secure = NODE_ENV === "production" || AUTH_COOKIE_SAME_SITE === "none";
        expect(policy.name).toBe(secure ? "__Host-software-session" : "software_session");
        expect(policy.options).toEqual({
          httpOnly: true,
          secure,
          sameSite: AUTH_COOKIE_SAME_SITE,
          path: "/",
        });
        expect(policy.options).not.toHaveProperty("domain");
      },
    );
  }

  it("reads only the configured cookie, including when other cookies precede it", () => {
    const { browser } = fixture();
    expect(browser.read({ cookie: `other=value; ${browser.name}=${token}` })).toBe(token);
    expect(browser.read({ cookie: "other=value" })).toBeUndefined();
    expect(browser.read({ cookie: `${browser.name}=invalid` })).toBeUndefined();
    expect(browser.read({ cookie: [token] })).toBeUndefined();
  });

  it("rejects duplicate session cookies instead of choosing an ambiguous credential", () => {
    const { browser } = fixture();
    expect(() =>
      browser.read({ cookie: `${browser.name}=${token}; ${browser.name}=${token}` }),
    ).toThrow(AppError);
  });

  it("derives stable, session-specific CSRF proofs independently of API key hashes", () => {
    const { browser } = fixture();
    const second = createSessionCookies(config, app.parseCookie.bind(app));
    const rotated = createSessionCookies(
      { ...config, API_KEY_PEPPER: "c".repeat(64) },
      app.parseCookie.bind(app),
    );
    expect(browser.csrfToken(sessionId)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(browser.csrfToken(sessionId)).toBe(second.csrfToken(sessionId));
    expect(browser.csrfToken(sessionId)).not.toBe(browser.csrfToken(otherId));
    expect(browser.csrfToken(sessionId)).not.toBe(rotated.csrfToken(sessionId));
  });
});

describe("cookie authentication", () => {
  it("authenticates a mutation only with a trusted origin and the current session proof", async () => {
    const { authenticate, headers } = fixture();
    await expect(
      authenticate({ method: "POST", headers, params: {} }, { kind: "session" }),
    ).resolves.toMatchObject({ ...identity, kind: "session", transport: "cookie" });
    expect(authenticateSession).toHaveBeenCalledExactlyOnceWith(token);
  });

  it.each([undefined, "null", "https://evil.example.invalid"])(
    "rejects mutation origin %s before touching the session",
    async (origin) => {
      const { authenticate, headers } = fixture();
      await expect(
        authenticate(
          { method: "POST", headers: { ...headers, origin }, params: {} },
          { kind: "session" },
        ),
      ).rejects.toHaveProperty("code", "forbidden");
      expect(authenticateSession).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "x".repeat(43)])("rejects a missing or forged CSRF proof", async (proof) => {
    const { authenticate, headers } = fixture();
    await expect(
      authenticate(
        { method: "POST", headers: { ...headers, "x-csrf-token": proof }, params: {} },
        { kind: "session" },
      ),
    ).rejects.toHaveProperty("code", "forbidden");
  });

  it("rejects a valid proof from a replaced session", async () => {
    const { authenticate, headers, browser } = fixture();
    await expect(
      authenticate(
        {
          method: "POST",
          headers: { ...headers, "x-csrf-token": browser.csrfToken(otherId) },
          params: {},
        },
        { kind: "session" },
      ),
    ).rejects.toHaveProperty("code", "forbidden");
  });

  it("rejects an old client session binding after the browser cookie has changed", async () => {
    const { authenticate, headers } = fixture();
    await expect(
      authenticate(
        { method: "GET", headers: { ...headers, "x-session-id": otherId }, params: {} },
        { kind: "session" },
      ),
    ).rejects.toHaveProperty("code", "unauthorized");
  });

  it("allows safe reads and bootstrap without a CSRF proof", async () => {
    const { authenticate, headers } = fixture();
    await expect(
      authenticate(
        { method: "GET", headers: { cookie: headers.cookie }, params: {} },
        { kind: "session" },
      ),
    ).resolves.toHaveProperty("session.id", sessionId);
  });

  it("does not fall back to cookies after an explicit bearer credential is rejected", async () => {
    const { authenticate, headers } = fixture();
    authenticateSession.mockRejectedValue(new AppError("unauthorized", "Synthetic rejection"));
    await expect(
      authenticate(
        {
          method: "POST",
          headers: { ...headers, authorization: "Bearer explicit-credential" },
          params: {},
        },
        { kind: "session" },
      ),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(authenticateSession).toHaveBeenCalledExactlyOnceWith("explicit-credential");
  });

  it("retains bearer operation without browser origin or CSRF headers", async () => {
    const { authenticate } = fixture();
    await expect(
      authenticate(
        { method: "POST", headers: { authorization: `Bearer ${token}` }, params: {} },
        { kind: "session" },
      ),
    ).resolves.toHaveProperty("session.id", sessionId);
  });
});
