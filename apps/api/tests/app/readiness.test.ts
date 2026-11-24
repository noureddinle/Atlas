import { getConfig, storageEnvSchema } from "@atlas/config";
import { createDatabase } from "@atlas/db";
import type { HealthCheck } from "@atlas/infra";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app/index.js";

const mocks = vi.hoisted(() => ({
  queueCheck: vi.fn<HealthCheck["check"]>(),
}));
vi.mock("../../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      vi.spyOn(queue, "healthCheck").mockReturnValue({
        name: "job-queue",
        critical: true,
        check: mocks.queueCheck,
      });
      return queue;
    }),
    createConfiguredResourceChanges: vi.fn(
      async (...args: Parameters<typeof actual.createConfiguredResourceChanges>) => {
        const changes = await actual.createConfiguredResourceChanges(...args);
        vi.spyOn(changes, "start").mockImplementation(() => {});
        return changes;
      },
    ),
  };
});

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-readiness-internal-secret",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});
const db = createDatabase(config);
const databaseCheck = vi.spyOn(db.getExecutor(), "executeQuery");
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

async function createApp() {
  const app = await buildApp({
    config,
    db,
    logger: false,
    checkoutConfig: {
      CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
      API_PUBLIC_ORIGIN: "https://api.example.invalid",
    },
    paymentLinksConfig: { PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/" },
  });
  apps.push(app);
  return app;
}

beforeEach(() => {
  for (const field of Object.keys(storageEnvSchema.shape)) vi.stubEnv(field, undefined);
  vi.clearAllMocks();
  databaseCheck.mockReset().mockResolvedValue({ rows: [] });
  mocks.queueCheck.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  try {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  } finally {
    vi.unstubAllEnvs();
  }
});
afterAll(async () => {
  vi.restoreAllMocks();
  await db.destroy();
});

describe("readiness through full API composition", () => {
  it("serves readiness through the real service composition, route registration and middleware", async () => {
    const app = await createApp();
    const response = await app.inject("/health/ready");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(databaseCheck).toHaveBeenCalledTimes(1);
    expect(mocks.queueCheck).toHaveBeenCalledTimes(1);
  });

  it.each(["database", "queue"] as const)(
    "reports %s failure safely and accepts traffic again after recovery",
    async (dependency) => {
      const app = await createApp();
      const error = new Error("private-host password=private-marker");
      if (dependency === "database") databaseCheck.mockRejectedValueOnce(error);
      else mocks.queueCheck.mockRejectedValueOnce(error);
      const unavailable = await app.inject("/health/ready");
      expect(unavailable.statusCode).toBe(503);
      expect(unavailable.json()).toEqual({
        error: { code: "service_unavailable", message: "Service unavailable" },
      });
      expect(unavailable.body).not.toContain("private-marker");
      expect((await app.inject("/health/ready")).statusCode).toBe(200);
    },
  );

  it("keeps liveness available while readiness fails", async () => {
    const app = await createApp();
    databaseCheck.mockRejectedValue(new Error("Database down"));
    mocks.queueCheck.mockRejectedValue(new Error("Queue down"));
    expect((await app.inject("/health/ready")).statusCode).toBe(503);
    expect((await app.inject("/health")).statusCode).toBe(200);
  });

  it("returns unavailable for a probe already in flight when shutdown starts", async () => {
    const app = await createApp();
    const sse = app.sse;
    if (!sse) throw new Error("Missing SSE admission in the API fixture");
    const stopSse = vi.spyOn(sse, "stop");
    let finish = () => {};
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    mocks.queueCheck.mockImplementationOnce(() => pending);
    const response = app.inject("/health/ready").then((reply) => reply);
    let closing: Promise<void> | undefined;
    try {
      await vi.waitFor(() => expect(mocks.queueCheck).toHaveBeenCalledTimes(1));
      closing = app.close();
      await vi.waitFor(() => expect(stopSse).toHaveBeenCalledTimes(1));
      finish();
      const reply = await response;
      expect(reply.statusCode).toBe(503);
      expect(reply.json()).toEqual({
        error: { code: "service_unavailable", message: "Service unavailable" },
      });
      await closing;
    } finally {
      finish();
      await response;
      await closing;
    }
  });

  it("does not change another API instance's readiness when one instance closes", async () => {
    const first = await createApp();
    const second = await createApp();
    expect((await first.inject("/health/ready")).statusCode).toBe(200);
    await first.close();
    expect((await second.inject("/health/ready")).statusCode).toBe(200);
  });
});
