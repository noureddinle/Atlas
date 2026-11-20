import { ApiKeyHasher } from "@atlas/crypto";
import type { ApiKey, DatabaseClient, Session, User } from "@atlas/db";
import { MemoryRateLimiter } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRateLimitMiddleware,
  type MiddlewareOptions,
  registerMiddleware,
} from "../../src/middleware/index.js";
import type { AuthContext } from "../../src/modules/auth/identity/index.js";
import { authRoutes } from "../../src/modules/auth/routes.js";
import type { AuthService } from "../../src/modules/auth/service.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../src/modules/merchants/access/index.js";
import { usersRoutes } from "../../src/modules/users/routes.js";
import type { UsersService } from "../../src/modules/users/service.js";
import { apiErrorHandler } from "../../src/plugins/errors.js";
import { configureValidation } from "../../src/plugins/validation.js";

const mocks = vi.hoisted(() => ({
  findKey: vi.fn(),
  touchKey: vi.fn(),
  lockKey: vi.fn(),
  readMerchant: vi.fn(),
  lockMerchant: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  findActiveApiKeyByHash: mocks.findKey,
  touchApiKey: mocks.touchKey,
  lockActiveApiKeyByHash: mocks.lockKey,
  withTransaction: async (_db: unknown, execute: (trx: unknown) => Promise<unknown>) => execute({}),
}));
vi.mock("../../src/modules/merchants/access/membership.js", () => ({
  requireMerchantAccess: mocks.readMerchant,
  lockMerchantAccess: mocks.lockMerchant,
}));

const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const date = new Date("2026-01-01T00:00:00Z");
const user: User = {
  id,
  email: "synthetic@example.invalid",
  full_name: "Synthetic seller",
  phone: null,
  preferred_lang: "fr",
  email_verified_at: date,
  disabled_at: null,
  password_changed_at: date,
  created_at: date,
  updated_at: date,
};
const session: Session = {
  id,
  user_id: id,
  created_at: date,
  last_seen_at: date,
  revoked_at: null,
  idle_expires_at: new Date("2099-01-01"),
  expires_at: new Date("2099-01-02"),
};
const key: ApiKey = {
  id,
  merchant_id: id,
  mode: "test",
  prefix: "sk_test_synthetic",
  label: "Synthetic",
  permissions: ["payments:read"],
  created_at: date,
  last_used_at: null,
  expires_at: null,
  revoked_at: null,
};
const db = {} as DatabaseClient;
const hasher = new ApiKeyHasher(Buffer.alloc(32, 7));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.findKey.mockResolvedValue(key);
  mocks.touchKey.mockResolvedValue(key);
  mocks.lockKey.mockResolvedValue(key);
  mocks.readMerchant.mockResolvedValue({ membership_role: "owner" });
  mocks.lockMerchant.mockResolvedValue({ membership_role: "owner" });
});

function identityRateLimit(capacity = 100) {
  return createRateLimitMiddleware({
    limiter: new MemoryRateLimiter({
      rule: { capacity, refillPerSecond: 1 },
      clock: { now: () => 0 },
    }),
    keySecret: Buffer.alloc(32, 9),
  });
}

function fixture(extra: Partial<MiddlewareOptions> = {}) {
  const authenticate = vi.fn(async (_token: string) => ({ user, session }));
  const app = Fastify({ logger: false });
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  const middlewareOptions: MiddlewareOptions = {
    db,
    sessions: { authenticate },
    apiKeyHasher: hasher,
    merchantRateLimit: identityRateLimit(),
    apiKeyRateLimit: identityRateLimit(),
    ...extra,
  };
  registerMiddleware(app, middlewareOptions);
  return { app, authenticate, middlewareOptions };
}

it("authenticates exactly once and lets auth handlers consume the middleware identity", async () => {
  const f = fixture();
  await f.app.register(authRoutes, { service: {} as AuthService });
  try {
    const response = await f.app.inject({
      url: "/v1/auth/session",
      headers: { authorization: "Bearer synthetic-session" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().user.id).toBe(id);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(f.authenticate).toHaveBeenCalledExactlyOnceWith("synthetic-session");
  } finally {
    await f.app.close();
  }
});

it("passes the validated user identity to another module without injecting an authenticator", async () => {
  const f = fixture();
  const current = vi.fn(async () => ({
    user: {
      id,
      email: user.email,
      fullName: user.full_name,
      phone: null,
      preferredLang: "fr",
      emailVerifiedAt: date.toISOString(),
      createdAt: date.toISOString(),
      updatedAt: date.toISOString(),
    },
  }));
  await f.app.register(usersRoutes, { service: { current } as unknown as UsersService });
  try {
    expect(
      (
        await f.app.inject({
          url: "/v1/users/me",
          headers: { authorization: "Bearer synthetic-session" },
        })
      ).statusCode,
    ).toBe(200);
    expect(current).toHaveBeenCalledExactlyOnceWith(id);
    expect(f.authenticate).toHaveBeenCalledTimes(1);
  } finally {
    await f.app.close();
  }
});

it("rejects missing bearer credentials before request-schema validation", async () => {
  const f = fixture();
  await f.app.register(authRoutes, { service: {} as AuthService });
  try {
    const response = await f.app.inject("/v1/auth/session");
    expect(response.statusCode).toBe(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(f.authenticate).not.toHaveBeenCalled();
  } finally {
    await f.app.close();
  }
});

it("requires verified email for routes whose policy declares it", async () => {
  const f = fixture({
    sessions: {
      authenticate: async () => ({ user: { ...user, email_verified_at: null }, session }),
    },
  });
  f.app.get(
    "/verified",
    { config: { access: { kind: "session", verifiedEmail: true } } },
    async () => ({ ok: true }),
  );
  try {
    expect(
      (
        await f.app.inject({
          url: "/verified",
          headers: { authorization: "Bearer synthetic-session" },
        })
      ).statusCode,
    ).toBe(403);
  } finally {
    await f.app.close();
  }
});

it("does not authenticate public auth routes and still protects their response headers", async () => {
  const rateLimit = createRateLimitMiddleware({
    limiter: new MemoryRateLimiter({ rule: { capacity: 10, refillPerSecond: 1 } }),
    keySecret: Buffer.alloc(32, 8),
  });
  const f = fixture({ rateLimit });
  const register = vi.fn(async () => undefined);
  await f.app.register(authRoutes, { service: { register } as unknown as AuthService });
  try {
    const response = await f.app.inject({
      method: "POST",
      url: "/v1/auth/register",
      payload: { email: user.email, fullName: user.full_name, password: "Synthetic password 123!" },
    });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ accepted: true });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(f.authenticate).not.toHaveBeenCalled();
  } finally {
    await f.app.close();
  }
});

it("rate-limits before the login service or authenticator can do expensive work", async () => {
  const consume = vi.fn(async () => ({
    allowed: false,
    retryAfterMs: 1500,
    remaining: 0,
    resetAfterMs: 1500,
  }));
  const f = fixture({
    rateLimit: createRateLimitMiddleware({ limiter: { consume }, keySecret: Buffer.alloc(32, 9) }),
  });
  const login = vi.fn();
  await f.app.register(authRoutes, { service: { login } as unknown as AuthService });
  try {
    const response = await f.app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: user.email, password: "Synthetic password" },
    });
    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("2");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(login).not.toHaveBeenCalled();
    expect(f.authenticate).not.toHaveBeenCalled();
  } finally {
    await f.app.close();
  }
});

it("does not expose IPs or email addresses in rate-limit keys", async () => {
  const consume = vi.fn(async () => ({
    allowed: true,
    retryAfterMs: 0,
    remaining: 1,
    resetAfterMs: 0,
  }));
  const f = fixture({
    rateLimit: createRateLimitMiddleware({ limiter: { consume }, keySecret: Buffer.alloc(32, 9) }),
  });
  f.app.post(
    "/limited",
    { config: { access: { kind: "public" }, rateLimit: { bucket: "test", email: true } } },
    async () => ({ ok: true }),
  );
  try {
    expect(
      (await f.app.inject({ method: "POST", url: "/limited", payload: { email: user.email } }))
        .statusCode,
    ).toBe(200);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(consume.mock.calls)).not.toContain(user.email);
    expect(JSON.stringify(consume.mock.calls)).not.toContain("127.0.0.1");
  } finally {
    await f.app.close();
  }
});

it("fails closed when a limited route has no configured limiter", async () => {
  const f = fixture();
  f.app.get(
    "/limited",
    { config: { access: { kind: "public" }, rateLimit: { bucket: "test" } } },
    async () => ({ ok: true }),
  );
  try {
    expect((await f.app.inject("/limited")).statusCode).toBe(500);
  } finally {
    await f.app.close();
  }
});

it("fails closed when the rate-limit backend is unavailable", async () => {
  const f = fixture({
    rateLimit: createRateLimitMiddleware({
      limiter: {
        consume: async () => {
          throw new Error("synthetic backend failure");
        },
      },
      keySecret: Buffer.alloc(32, 9),
    }),
  });
  f.app.get(
    "/limited",
    { config: { access: { kind: "public" }, rateLimit: { bucket: "test" } } },
    async () => ({ ok: true }),
  );
  try {
    expect((await f.app.inject("/limited")).statusCode).toBe(503);
  } finally {
    await f.app.close();
  }
});

it("enforces merchant roles using the route's declared policy", async () => {
  const f = fixture();
  mocks.readMerchant.mockRejectedValue(new AppError("forbidden", "Forbidden"));
  f.app.get(
    "/merchants/:merchantId",
    { config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } } },
    async () => ({ ok: true }),
  );
  try {
    expect(
      (
        await f.app.inject({
          url: `/merchants/${id}`,
          headers: { authorization: "Bearer synthetic-session" },
        })
      ).statusCode,
    ).toBe(403);
  } finally {
    await f.app.close();
  }
});

function merchantRoute(app: ReturnType<typeof Fastify>, path = "/merchants/:merchantId/:mode") {
  app.get(
    path,
    {
      config: {
        access: {
          kind: "merchant",
          verifiedEmail: true,
          roles: ["owner"],
          apiKeyPermission: "payments:read",
        },
      },
    },
    async () => ({ ok: true }),
  );
}

it("accepts permitted API keys without treating them as sessions", async () => {
  const f = fixture();
  merchantRoute(f.app);
  const secret = hasher.generate("sk", "test").key;
  try {
    expect(
      (
        await f.app.inject({
          url: `/merchants/${id}/test`,
          headers: { authorization: `Bearer ${secret}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(f.authenticate).not.toHaveBeenCalled();
    expect(mocks.touchKey).toHaveBeenCalledTimes(1);
  } finally {
    await f.app.close();
  }
});

it.each([`/merchants/${other}/test`, `/merchants/${id}/live`])(
  "rejects API-key scope mismatch: %s",
  async (url) => {
    const f = fixture();
    merchantRoute(f.app);
    const secret = hasher.generate("sk", "test").key;
    try {
      expect(
        (await f.app.inject({ url, headers: { authorization: `Bearer ${secret}` } })).statusCode,
      ).toBe(401);
      expect(mocks.touchKey).not.toHaveBeenCalled();
    } finally {
      await f.app.close();
    }
  },
);

it("rejects a permission revoked between key authentication and key touch", async () => {
  const f = fixture();
  merchantRoute(f.app);
  mocks.touchKey.mockResolvedValue({ ...key, permissions: [] });
  try {
    expect(
      (
        await f.app.inject({
          url: `/merchants/${id}/test`,
          headers: { authorization: `Bearer ${hasher.generate("sk", "test").key}` },
        })
      ).statusCode,
    ).toBe(401);
  } finally {
    await f.app.close();
  }
});

it("rejects API keys on session-only routes", async () => {
  const f = fixture();
  await f.app.register(authRoutes, { service: {} as AuthService });
  try {
    expect(
      (
        await f.app.inject({
          url: "/v1/auth/session",
          headers: { authorization: `Bearer ${hasher.generate("sk", "test").key}` },
        })
      ).statusCode,
    ).toBe(401);
    expect(mocks.findKey).not.toHaveBeenCalled();
  } finally {
    await f.app.close();
  }
});

it("authenticates checkout capabilities separately and sets private response headers", async () => {
  const authenticate = vi.fn(async () => ({
    kind: "checkout_token" as const,
    checkoutSessionId: id,
    mode: "test" as const,
  }));
  const f = fixture({ checkout: { authenticate } });
  f.app.get(
    "/checkout/:checkoutToken",
    { config: { access: { kind: "checkout_token" } } },
    async (request) => ({ kind: request.auth?.principal.kind }),
  );
  try {
    const token = `checkout_${"x".repeat(43)}`;
    const response = await f.app.inject(`/checkout/${token}`);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ kind: "checkout_token" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(authenticate).toHaveBeenCalledExactlyOnceWith(token);
    expect(f.authenticate).not.toHaveBeenCalled();
  } finally {
    await f.app.close();
  }
});

it("fails closed on a route without an explicit access policy while preserving 404s", async () => {
  const f = fixture();
  f.app.get("/unclassified", async () => ({ ok: true }));
  try {
    expect((await f.app.inject("/unclassified")).statusCode).toBe(500);
    expect((await f.app.inject("/missing")).statusCode).toBe(404);
  } finally {
    await f.app.close();
  }
});

it("preserves fresh, locked merchant checks for mutations", async () => {
  const context: AuthContext = {
    principal: { kind: "session", user, session },
    merchant: { merchantId: id, mode: "test" },
  };
  const access = requireMerchantActor(context);
  const trx = {} as Parameters<typeof authorizeMerchantWrite>[0];
  await authorizeMerchantWrite(trx, access, { roles: ["owner"] });
  expect(mocks.lockMerchant).toHaveBeenCalledExactlyOnceWith(trx, id, id, ["owner"]);
  mocks.lockMerchant.mockRejectedValueOnce(new AppError("forbidden", "Membership revoked"));
  await expect(authorizeMerchantWrite(trx, access, { roles: ["owner"] })).rejects.toMatchObject({
    code: "forbidden",
  });
});

it("rechecks API-key access on both reads and transactional writes", async () => {
  const context: AuthContext = {
    principal: { kind: "api_key", apiKey: key, keyHash: "synthetic-hash" },
    merchant: { merchantId: id, mode: "test" },
  };
  const access = requireMerchantActor(context);
  mocks.findKey.mockResolvedValueOnce(undefined);
  await expect(
    authorizeMerchantRead(db, access, { roles: ["owner"], apiKeyPermission: "payments:read" }),
  ).rejects.toMatchObject({ code: "unauthorized" });
  mocks.lockKey.mockResolvedValueOnce(undefined);
  await expect(
    authorizeMerchantWrite({} as Parameters<typeof authorizeMerchantWrite>[0], access, {
      roles: ["owner"],
      apiKeyPermission: "payments:read",
    }),
  ).rejects.toMatchObject({ code: "unauthorized" });
});

describe("authorized identity rate limits", () => {
  const apps: ReturnType<typeof Fastify>[] = [];
  const allowed = () => ({
    allowed: true,
    remaining: 100,
    retryAfterMs: 0,
    resetAfterMs: 0,
  });

  function identitySpy() {
    const consume = vi.fn(async (_key: string) => allowed());
    return {
      consume,
      middleware: createRateLimitMiddleware({
        limiter: { consume },
        keySecret: Buffer.alloc(32, 9),
      }),
    };
  }

  function quotaFixture(extra: Partial<MiddlewareOptions> = {}) {
    const f = fixture(extra);
    apps.push(f.app);
    merchantRoute(f.app);
    const handler = vi.fn(async () => {});
    f.app.addHook("preHandler", handler);

    function request(
      input: {
        merchantId?: string;
        mode?: "test" | "live";
        token?: string;
        remoteAddress?: string;
        path?: string;
      } = {},
    ) {
      return f.app.inject({
        method: "GET",
        url: `/${input.path ?? "merchants"}/${input.merchantId ?? id}/${input.mode ?? "test"}`,
        headers: { authorization: `Bearer ${input.token ?? "synthetic-session"}` },
        remoteAddress: input.remoteAddress ?? "127.0.0.1",
      });
    }

    return { ...f, handler, request };
  }

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it("shares a merchant budget across routes and modes without charging an API-key budget for sessions", async () => {
    const apiKeyLimit = vi.fn(async () => {});
    const f = quotaFixture({
      merchantRateLimit: identityRateLimit(1),
      apiKeyRateLimit: apiKeyLimit,
    });
    merchantRoute(f.app, "/other/:merchantId/:mode");

    expect((await f.request()).statusCode).toBe(200);
    const denied = await f.request({ path: "other", mode: "live" });
    expect(denied.statusCode).toBe(429);
    expect(denied.headers["retry-after"]).toBe("1");
    expect(denied.headers["cache-control"]).toBe("no-store");
    expect(f.handler).toHaveBeenCalledTimes(1);
    expect(apiKeyLimit).not.toHaveBeenCalled();
  });

  it("isolates merchant budgets even when requests come from the same session and IP", async () => {
    const f = quotaFixture({ merchantRateLimit: identityRateLimit(1) });
    expect((await f.request()).statusCode).toBe(200);
    expect((await f.request({ merchantId: other })).statusCode).toBe(200);
    expect((await f.request()).statusCode).toBe(429);
    expect(f.handler).toHaveBeenCalledTimes(2);
  });

  it("enforces the merchant burst during concurrent requests", async () => {
    const f = quotaFixture({ merchantRateLimit: identityRateLimit(2) });
    const responses = await Promise.all(Array.from({ length: 6 }, () => f.request()));
    expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(2);
    expect(responses.filter((response) => response.statusCode === 429)).toHaveLength(4);
    expect(f.handler).toHaveBeenCalledTimes(2);
  });

  it("checks an API-key budget before the merchant budget and cannot bypass it by changing IP", async () => {
    const merchant = identitySpy();
    const f = quotaFixture({
      merchantRateLimit: merchant.middleware,
      apiKeyRateLimit: identityRateLimit(1),
    });
    const token = hasher.generate("sk", "test").key;
    expect((await f.request({ token, remoteAddress: "198.51.100.1" })).statusCode).toBe(200);
    const denied = await f.request({ token, remoteAddress: "198.51.100.2" });
    expect(denied.statusCode).toBe(429);
    expect(merchant.consume).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledTimes(1);
  });

  it("gives separate keys independent budgets within the same merchant", async () => {
    const f = quotaFixture({ apiKeyRateLimit: identityRateLimit(1) });
    const first = hasher.generate("sk", "test").key;
    const second = hasher.generate("sk", "test").key;
    const secondRecord = { ...key, id: other };
    mocks.findKey
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(secondRecord);
    mocks.touchKey
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(key)
      .mockResolvedValueOnce(secondRecord);

    expect((await f.request({ token: first })).statusCode).toBe(200);
    expect((await f.request({ token: first })).statusCode).toBe(429);
    expect((await f.request({ token: second })).statusCode).toBe(200);
    expect(f.handler).toHaveBeenCalledTimes(2);
  });

  it("shares one merchant budget across distinct keys, environments and session transport", async () => {
    const f = quotaFixture({ merchantRateLimit: identityRateLimit(2) });
    const first = hasher.generate("sk", "test").key;
    const second = hasher.generate("sk", "live").key;
    const liveRecord = { ...key, id: other, mode: "live" as const };
    mocks.findKey.mockResolvedValueOnce(key).mockResolvedValueOnce(liveRecord);
    mocks.touchKey.mockResolvedValueOnce(key).mockResolvedValueOnce(liveRecord);

    expect((await f.request({ token: first })).statusCode).toBe(200);
    expect((await f.request({ token: second, mode: "live" })).statusCode).toBe(200);
    expect((await f.request({ mode: "live" })).statusCode).toBe(429);
    expect(f.handler).toHaveBeenCalledTimes(2);
  });

  it("uses hashed identities without placing merchant IDs, key IDs or credentials in bucket keys", async () => {
    const merchant = identitySpy();
    const apiKey = identitySpy();
    const f = quotaFixture({
      merchantRateLimit: merchant.middleware,
      apiKeyRateLimit: apiKey.middleware,
    });
    mocks.findKey.mockResolvedValueOnce({ ...key, id: other });
    mocks.touchKey.mockResolvedValueOnce({ ...key, id: other });
    const token = hasher.generate("sk", "test").key;
    expect((await f.request({ token })).statusCode).toBe(200);

    expect(merchant.consume.mock.calls[0]?.[0]).toMatch(/^api:merchant:[a-f0-9]{64}$/);
    expect(apiKey.consume.mock.calls[0]?.[0]).toMatch(/^api:api_key:[a-f0-9]{64}$/);
    const stored = JSON.stringify([merchant.consume.mock.calls, apiKey.consume.mock.calls]);
    for (const value of [id, other, token]) expect(stored).not.toContain(value);
  });

  it.each(["authentication", "membership", "key scope", "key revocation"] as const)(
    "does not charge business quotas after failed %s",
    async (failure) => {
      const merchant = identitySpy();
      const apiKey = identitySpy();
      const f = quotaFixture({
        merchantRateLimit: merchant.middleware,
        apiKeyRateLimit: apiKey.middleware,
      });
      let token = "synthetic-session";
      let merchantId = id;
      let expected = 401;
      if (failure === "authentication") {
        f.authenticate.mockRejectedValueOnce(new AppError("unauthorized", "Rejected"));
      } else if (failure === "membership") {
        mocks.readMerchant.mockRejectedValueOnce(new AppError("forbidden", "Rejected"));
        expected = 403;
      } else {
        token = hasher.generate("sk", "test").key;
        if (failure === "key scope") merchantId = other;
        else mocks.touchKey.mockResolvedValueOnce({ ...key, permissions: [] });
      }

      expect((await f.request({ token, merchantId })).statusCode).toBe(expected);
      expect(merchant.consume).not.toHaveBeenCalled();
      expect(apiKey.consume).not.toHaveBeenCalled();
      expect(f.handler).not.toHaveBeenCalled();
    },
  );

  it.each(["merchantRateLimit", "apiKeyRateLimit"] as const)(
    "rejects protected requests when %s is not configured",
    async (missing) => {
      const f = quotaFixture();
      delete f.middlewareOptions[missing];
      const token =
        missing === "apiKeyRateLimit" ? hasher.generate("sk", "test").key : "synthetic-session";
      expect((await f.request({ token })).statusCode).toBe(500);
      expect(f.handler).not.toHaveBeenCalled();
    },
  );

  it.each(["merchant", "api_key"] as const)(
    "rejects requests safely when the %s limiter throws",
    async (subject) => {
      const failing = identitySpy();
      failing.consume.mockRejectedValueOnce(new Error("sensitive-backend-details"));
      const f = quotaFixture(
        subject === "merchant"
          ? { merchantRateLimit: failing.middleware }
          : { apiKeyRateLimit: failing.middleware },
      );
      const token = subject === "api_key" ? hasher.generate("sk", "test").key : "synthetic-session";
      const response = await f.request({ token });

      expect(response.statusCode).toBe(503);
      expect(response.body).not.toContain("sensitive-backend-details");
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["www-authenticate"]).toBeUndefined();
      expect(f.handler).not.toHaveBeenCalled();
    },
  );

  it.each(["merchant", "api_key"] as const)(
    "returns rounded Retry-After when the %s quota is exhausted",
    async (subject) => {
      const denied = identitySpy();
      denied.consume.mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        retryAfterMs: 1501,
        resetAfterMs: 1501,
      });
      const f = quotaFixture(
        subject === "merchant"
          ? { merchantRateLimit: denied.middleware }
          : { apiKeyRateLimit: denied.middleware },
      );
      const token = subject === "api_key" ? hasher.generate("sk", "test").key : "synthetic-session";
      const response = await f.request({ token });

      expect(response.statusCode).toBe(429);
      expect(response.headers["retry-after"]).toBe("2");
      expect(response.headers["www-authenticate"]).toBeUndefined();
      expect(f.handler).not.toHaveBeenCalled();
    },
  );

  it.each(["merchant", "api_key"] as const)(
    "applies an additional %s route budget after authorization using the matching limiter",
    async (subject) => {
      const merchant = identitySpy();
      const apiKey = identitySpy();
      const f = quotaFixture({
        merchantRateLimit: merchant.middleware,
        apiKeyRateLimit: apiKey.middleware,
      });
      f.app.get(
        "/scoped/:merchantId/:mode",
        {
          config: {
            access: {
              kind: "merchant",
              verifiedEmail: true,
              roles: ["owner"],
              apiKeyPermission: "payments:read",
            },
            rateLimit: { bucket: "scoped", subject },
          },
        },
        async () => ({ ok: true }),
      );

      const token = hasher.generate("sk", "test").key;
      expect((await f.request({ token, path: "scoped" })).statusCode).toBe(200);
      const selected = subject === "merchant" ? merchant : apiKey;
      const otherLimiter = subject === "merchant" ? apiKey : merchant;
      expect(selected.consume).toHaveBeenCalledTimes(2);
      expect(selected.consume.mock.calls[1]?.[0]).toMatch(new RegExp(`^scoped:${subject}:`));
      expect(otherLimiter.consume).toHaveBeenCalledTimes(1);
      expect(mocks.touchKey).toHaveBeenCalledTimes(1);
      expect(mocks.touchKey.mock.invocationCallOrder[0]).toBeLessThan(
        selected.consume.mock.invocationCallOrder[0] ?? 0,
      );
    },
  );

  it.each(["public", "session"] as const)(
    "does not apply merchant or key budgets to %s access",
    async (kind) => {
      const merchant = identitySpy();
      const apiKey = identitySpy();
      const f = quotaFixture({
        merchantRateLimit: merchant.middleware,
        apiKeyRateLimit: apiKey.middleware,
      });
      f.app.get(
        "/unscoped",
        {
          config: { access: kind === "public" ? { kind: "public" } : { kind: "session" } },
        },
        async () => ({ ok: true }),
      );

      expect(
        (
          await f.app.inject({
            url: "/unscoped",
            headers: { authorization: "Bearer synthetic-session" },
          })
        ).statusCode,
      ).toBe(200);
      expect(merchant.consume).not.toHaveBeenCalled();
      expect(apiKey.consume).not.toHaveBeenCalled();
    },
  );

  it.each(["merchant", "api_key"] as const)(
    "rejects a %s route budget without an authorized identity instead of using URL identities",
    async (subject) => {
      const merchant = identitySpy();
      const apiKey = identitySpy();
      const f = quotaFixture({
        merchantRateLimit: merchant.middleware,
        apiKeyRateLimit: apiKey.middleware,
      });
      f.app.get(
        "/public/:merchantId/:mode",
        {
          config: { access: { kind: "public" }, rateLimit: { bucket: "scoped", subject } },
        },
        async () => ({ ok: true }),
      );

      expect((await f.request({ path: "public" })).statusCode).toBe(500);
      expect(merchant.consume).not.toHaveBeenCalled();
      expect(apiKey.consume).not.toHaveBeenCalled();
      expect(f.handler).not.toHaveBeenCalled();
    },
  );
});
