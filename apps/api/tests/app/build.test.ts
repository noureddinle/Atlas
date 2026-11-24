import { getConfig } from "@atlas/config";
import type { FastifyInstance, FastifyServerOptions } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app/build.js";

const mocks = vi.hoisted(() => ({
  apps: [] as Array<{ close(): Promise<void> }>,
  createRuntime: vi.fn(),
  closeRuntime: vi.fn(),
  startJobs: vi.fn(),
  startNotifications: vi.fn(),
  registerMiddleware: vi.fn(),
  merchantRateLimit: vi.fn(),
  apiKeyRateLimit: vi.fn(),
  stopSse: vi.fn(),
  readinessState: { acceptingWork: false },
}));

vi.mock("fastify", async (original) => {
  const actual = await original<typeof import("fastify")>();
  return {
    ...actual,
    default: (options?: FastifyServerOptions) => {
      const app = actual.default(options);
      vi.spyOn(app, "close");
      mocks.apps.push(app);
      return app;
    },
  };
});
vi.mock("../../src/app/runtime.js", () => ({ createAppRuntime: mocks.createRuntime }));
vi.mock("../../src/app/services.js", () => ({
  createAppAccessServices: async () => ({
    authService: {},
    checkoutService: { authenticate() {} },
  }),
  createAppServices: () => ({}),
}));
vi.mock("../../src/app/routes.js", () => ({
  registerAppRoutes: async () => {},
  registerBaseRoutes: async (app: FastifyInstance) => {
    app.get("/test/request-ip", (request) => ({ ip: request.ip }));
  },
}));
vi.mock("../../src/middleware/index.js", () => ({ registerMiddleware: mocks.registerMiddleware }));
vi.mock("../../src/documentation/index.js", () => ({ registerDocumentation: async () => {} }));

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  AI_SERVICE_URL: "http://127.0.0.1:1",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.apps.length = 0;
  mocks.readinessState.acceptingWork = false;
  mocks.closeRuntime.mockResolvedValue(undefined);
  mocks.startJobs.mockResolvedValue(undefined);
  mocks.createRuntime.mockResolvedValue({
    config,
    db: {},
    crypto: {},
    jobs: { start: mocks.startJobs },
    rateLimit: () => {},
    callbackRateLimit: () => {},
    merchantRateLimit: mocks.merchantRateLimit,
    apiKeyRateLimit: mocks.apiKeyRateLimit,
    sse: { stop: mocks.stopSse },
    resourceChanges: { start: mocks.startNotifications },
    close: mocks.closeRuntime,
    readinessState: mocks.readinessState,
  });
});
afterEach(async () => {
  await Promise.allSettled(mocks.apps.map((app) => app.close()));
});

describe("application logger and startup ownership", () => {
  it("marks readiness only after queue and notification startup finish", async () => {
    mocks.startJobs.mockImplementationOnce(async () => {
      expect(mocks.readinessState.acceptingWork).toBe(false);
    });
    mocks.startNotifications.mockImplementationOnce(() => {
      expect(mocks.readinessState.acceptingWork).toBe(false);
    });
    const app = await buildApp({ config, logger: false });
    expect(mocks.readinessState.acceptingWork).toBe(true);
    await app.close();
  });

  it("stays unavailable when queue startup fails", async () => {
    const error = new Error("Queue startup failed");
    mocks.startJobs.mockRejectedValueOnce(error);
    await expect(buildApp({ config, logger: false })).rejects.toBe(error);
    expect(mocks.readinessState.acceptingWork).toBe(false);
    expect(mocks.startNotifications).not.toHaveBeenCalled();
    expect(mocks.closeRuntime).toHaveBeenCalledTimes(1);
  });

  it("stays unavailable when notification startup fails", async () => {
    const error = new Error("Notification startup failed");
    mocks.startNotifications.mockImplementationOnce(() => {
      throw error;
    });
    await expect(buildApp({ config, logger: false })).rejects.toBe(error);
    expect(mocks.readinessState.acceptingWork).toBe(false);
  });

  it("stops advertising readiness before stopping SSE or closing resources", async () => {
    mocks.stopSse.mockImplementationOnce(() => {
      expect(mocks.readinessState.acceptingWork).toBe(false);
    });
    mocks.closeRuntime.mockImplementationOnce(async () => {
      expect(mocks.readinessState.acceptingWork).toBe(false);
    });
    const app = await buildApp({ config, logger: false });
    expect(mocks.readinessState.acceptingWork).toBe(true);
    await app.close();
    expect(mocks.readinessState.acceptingWork).toBe(false);
  });

  it("remains unavailable when shutdown cleanup fails", async () => {
    const error = new Error("Runtime cleanup failed");
    mocks.closeRuntime.mockRejectedValueOnce(error);
    const app = await buildApp({ config, logger: false });
    await expect(app.close()).rejects.toBe(error);
    expect(mocks.readinessState.acceptingWork).toBe(false);
  });

  it.each([false, true])("shares Fastify's logger with runtime when logger=%s", async (logger) => {
    const app = await buildApp({ config, logger });
    expect(mocks.createRuntime.mock.calls[0]?.[0].config).toBe(config);
    expect(mocks.createRuntime.mock.calls[0]?.[1]).toBe(app.log);
    expect(mocks.startNotifications).toHaveBeenCalledTimes(1);
    await app.close();
    expect(mocks.closeRuntime).toHaveBeenCalledTimes(1);
  });

  it("closes Fastify when runtime initialization fails", async () => {
    const failure = new Error("Synthetic runtime initialization failure");
    mocks.createRuntime.mockRejectedValueOnce(failure);
    await expect(buildApp({ config, logger: false })).rejects.toBe(failure);
    expect(mocks.apps).toHaveLength(1);
    expect(mocks.apps[0]?.close).toHaveBeenCalledTimes(1);
    expect(mocks.closeRuntime).not.toHaveBeenCalled();
  });

  it("preserves startup and cleanup failures when notification startup fails", async () => {
    const startup = new Error("Synthetic notification startup failure");
    const cleanup = new Error("Synthetic runtime cleanup failure");
    mocks.startNotifications.mockImplementation(() => {
      throw startup;
    });
    mocks.closeRuntime.mockRejectedValue(cleanup);
    await expect(buildApp({ config, logger: false })).rejects.toMatchObject({
      errors: [startup, cleanup],
    });
    expect(mocks.closeRuntime).toHaveBeenCalledTimes(1);
    expect(mocks.apps[0]?.close).toHaveBeenCalledTimes(1);
  });
});

describe("application HTTP hardening", () => {
  it("applies configured receiving deadlines and socket reuse limits to the HTTP server", async () => {
    const app = await buildApp({
      config: {
        ...config,
        API_REQUEST_TIMEOUT_MS: 12_000,
        API_KEEP_ALIVE_TIMEOUT_MS: 45_000,
        API_MAX_REQUESTS_PER_SOCKET: 250,
      },
      logger: false,
    });

    expect(app.server.requestTimeout).toBe(12_000);
    expect(app.server.keepAliveTimeout).toBe(45_000);
    expect(app.server.maxRequestsPerSocket).toBe(250);
  });

  it("ignores forged forwarding headers when no proxy is trusted", async () => {
    const app = await buildApp({ config, logger: false });
    const response = await app.inject({
      method: "GET",
      url: "/test/request-ip",
      remoteAddress: "198.51.100.20",
      headers: { "x-forwarded-for": "203.0.113.9" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ip: "198.51.100.20" });
  });

  it.each([
    {
      name: "accepts forwarding from an explicitly trusted IPv4 proxy",
      remoteAddress: "127.0.0.1",
      forwardedFor: "203.0.113.9",
      expectedIp: "203.0.113.9",
    },
    {
      name: "accepts forwarding from an explicitly trusted IPv6 proxy",
      remoteAddress: "::1",
      forwardedFor: "2001:db8::42",
      expectedIp: "2001:db8::42",
    },
    {
      name: "ignores forwarding from an untrusted peer",
      remoteAddress: "198.51.100.20",
      forwardedFor: "203.0.113.9",
      expectedIp: "198.51.100.20",
    },
    {
      name: "stops at the first untrusted intermediary in a forwarding chain",
      remoteAddress: "127.0.0.1",
      forwardedFor: "203.0.113.9, 198.51.100.20",
      expectedIp: "198.51.100.20",
    },
    {
      name: "uses the peer address when a trusted proxy sends no forwarding header",
      remoteAddress: "127.0.0.1",
      forwardedFor: undefined,
      expectedIp: "127.0.0.1",
    },
  ])("$name", async ({ remoteAddress, forwardedFor, expectedIp }) => {
    const app = await buildApp({
      config: { ...config, API_TRUSTED_PROXIES: ["127.0.0.1/32", "::1/128"] },
      logger: false,
    });
    const response = await app.inject({
      method: "GET",
      url: "/test/request-ip",
      remoteAddress,
      headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ip: expectedIp });
  });
});

it("passes both runtime identity limiters to the access middleware", async () => {
  const app = await buildApp({ config, logger: false });
  expect(mocks.registerMiddleware).toHaveBeenCalledExactlyOnceWith(
    app,
    expect.objectContaining({
      merchantRateLimit: mocks.merchantRateLimit,
      apiKeyRateLimit: mocks.apiKeyRateLimit,
    }),
  );
});

it("stops SSE admission before closing the runtime", async () => {
  const app = await buildApp({ config, logger: false });
  expect(app.sse).toBeDefined();
  await app.close();
  expect(mocks.stopSse).toHaveBeenCalledTimes(1);
  expect(mocks.stopSse.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.closeRuntime.mock.invocationCallOrder[0] ?? 0,
  );
});
