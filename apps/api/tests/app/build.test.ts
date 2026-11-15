import { getConfig } from "@software/config";
import type { FastifyServerOptions } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app/build.js";

const mocks = vi.hoisted(() => ({
  apps: [] as Array<{ close(): Promise<void> }>,
  createRuntime: vi.fn(),
  closeRuntime: vi.fn(),
  startJobs: vi.fn(),
  startNotifications: vi.fn(),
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
  registerBaseRoutes: async () => {},
}));
vi.mock("../../src/middleware/index.js", () => ({ registerMiddleware() {} }));
vi.mock("../../src/documentation/index.js", () => ({ registerDocumentation: async () => {} }));

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  AI_SERVICE_URL: "http://127.0.0.1:1",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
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
  mocks.closeRuntime.mockResolvedValue(undefined);
  mocks.startJobs.mockResolvedValue(undefined);
  mocks.createRuntime.mockResolvedValue({
    config,
    db: {},
    crypto: {},
    jobs: { start: mocks.startJobs },
    rateLimit: () => {},
    callbackRateLimit: () => {},
    resourceChanges: { start: mocks.startNotifications },
    close: mocks.closeRuntime,
  });
});
afterEach(async () => {
  await Promise.allSettled(mocks.apps.map((app) => app.close()));
});

describe("application logger and startup ownership", () => {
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
