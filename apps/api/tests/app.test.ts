import { getConfig } from "@software/config";
import { createDatabase } from "@software/db";
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app/index.js";
import {
  type ApiRuntime,
  createApiJobQueue,
  createConfiguredResourceChanges,
} from "../src/bootstrap/index.js";

// Keep the real queue and notification facade, with their connection startup stubbed.
// These HTTP tests do not need a running PostgreSQL instance.
vi.mock("../src/bootstrap/index.js", async (original) => {
  const actual = await original<typeof import("../src/bootstrap/index.js")>();
  return {
    ...actual,
    createApiJobQueue: vi.fn((...args: Parameters<typeof actual.createApiJobQueue>) => {
      const queue = actual.createApiJobQueue(...args);
      vi.spyOn(queue, "start").mockResolvedValue();
      vi.spyOn(queue, "stop").mockResolvedValue();
      return queue;
    }),
    createConfiguredResourceChanges: vi.fn(
      async (...args: Parameters<typeof actual.createConfiguredResourceChanges>) => {
        const changes = await actual.createConfiguredResourceChanges(...args);
        vi.spyOn(changes, "start").mockImplementation(() => {});
        vi.spyOn(changes, "close");
        return changes;
      },
    ),
  };
});

const config = getConfig({
  DATABASE_URL:
    process.env.DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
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
const checkoutConfig = {
  CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
  API_PUBLIC_ORIGIN: "https://api.example.invalid",
};
const paymentLinksConfig = {
  PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/",
};
const app = await buildApp({ config, checkoutConfig, paymentLinksConfig, logger: false });
afterAll(() => app.close());

it("GET /health works without connecting to Postgres", async () => {
  const response = await app.inject({ method: "GET", url: "/health" });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
});
it("validates echo bodies and idempotency headers", async () => {
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/v1/_echo",
        payload: { message: "synthetic" },
        headers: { "idempotency-key": "synthetic-key" },
      })
    ).json(),
  ).toEqual({ message: "synthetic" });
  for (const payload of [{}, { message: "" }, { message: "ok", card: "synthetic-only" }]) {
    const response = await app.inject({ method: "POST", url: "/v1/_echo", payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("validation_error");
  }
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/v1/_echo",
        payload: { message: "ok" },
        headers: { "idempotency-key": "bad key" },
      })
    ).statusCode,
  ).toBe(400);
});
it("restricts CORS to the configured origin", async () => {
  const allowed = await app.inject({ url: "/health", headers: { origin: config.WEB_ORIGIN } });
  expect(allowed.headers["access-control-allow-origin"]).toBe(config.WEB_ORIGIN);
  const denied = await app.inject({
    url: "/health",
    headers: { origin: "https://untrusted.invalid" },
  });
  expect(denied.headers["access-control-allow-origin"]).not.toBe("https://untrusted.invalid");
});
it("keeps HEAD health checks and CORS preflight public with access middleware installed", async () => {
  expect((await app.inject({ method: "HEAD", url: "/health" })).statusCode).toBe(200);
  const preflight = await app.inject({
    method: "OPTIONS",
    url: "/v1/auth/login",
    headers: {
      origin: config.WEB_ORIGIN,
      "access-control-request-method": "POST",
    },
  });
  expect(preflight.statusCode).toBe(204);
  expect(preflight.headers["access-control-allow-origin"]).toBe(config.WEB_ORIGIN);
});
it("returns a safe error envelope for an unavailable database", async () => {
  const unavailable = createDatabase({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  });
  const isolated = await buildApp({
    config,
    checkoutConfig,
    paymentLinksConfig,
    db: unavailable,
    logger: false,
  });
  try {
    const response = await isolated.inject("/health/db");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: { code: "database_unavailable", message: "Database unavailable" },
    });
  } finally {
    await isolated.close();
    await unavailable.destroy();
  }
});

it("closes shared resources while leaving an injected database caller-owned", async () => {
  const db = createDatabase({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  });
  const destroy = vi.spyOn(db, "destroy");
  let crypto: ApiRuntime["crypto"] | undefined;
  const isolated = await buildApp({
    config,
    checkoutConfig,
    paymentLinksConfig,
    db,
    logger: false,
    configureIntegrations(runtime) {
      crypto = runtime.crypto;
      vi.spyOn(crypto.fieldEncryptor, "clearCache");
      return {};
    },
  });
  const queue = vi.mocked(createApiJobQueue).mock.results.at(-1)?.value;
  const changes = await vi.mocked(createConfiguredResourceChanges).mock.results.at(-1)?.value;

  try {
    expect(queue?.start).toHaveBeenCalledTimes(1);
    expect(changes?.start).toHaveBeenCalledTimes(1);
    expect(queue?.stop).not.toHaveBeenCalled();
    await isolated.close();
    expect(queue?.stop).toHaveBeenCalledTimes(1);
    expect(changes?.close).toHaveBeenCalledTimes(1);
    expect(crypto?.fieldEncryptor.clearCache).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();
  } finally {
    await isolated.close();
    await db.destroy();
  }
});

it("cleans up resources when integration configuration fails before queue startup", async () => {
  const db = createDatabase({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  });
  const destroy = vi.spyOn(db, "destroy");
  const failure = new Error("synthetic integration failure");
  let crypto: ApiRuntime["crypto"] | undefined;

  try {
    await expect(
      buildApp({
        config,
        checkoutConfig,
        paymentLinksConfig,
        db,
        logger: false,
        configureIntegrations(runtime) {
          crypto = runtime.crypto;
          vi.spyOn(crypto.fieldEncryptor, "clearCache");
          throw failure;
        },
      }),
    ).rejects.toBe(failure);
    const queue = vi.mocked(createApiJobQueue).mock.results.at(-1)?.value;
    const changes = await vi.mocked(createConfiguredResourceChanges).mock.results.at(-1)?.value;
    expect(queue?.start).not.toHaveBeenCalled();
    expect(changes?.start).not.toHaveBeenCalled();
    expect(changes?.close).toHaveBeenCalledTimes(1);
    expect(queue?.stop).toHaveBeenCalledTimes(1);
    expect(crypto?.fieldEncryptor.clearCache).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();
  } finally {
    await db.destroy();
  }
});

it("cleans up acquired resources when notification startup fails after app readiness", async () => {
  const db = createDatabase({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  });
  const destroy = vi.spyOn(db, "destroy");
  const failure = new Error("Synthetic notification startup failure");
  const start = vi.fn(() => {
    throw failure;
  });
  const close = vi.fn<() => Promise<void>>().mockResolvedValue();
  vi.mocked(createConfiguredResourceChanges).mockResolvedValueOnce({
    source: { subscribe: vi.fn() },
    start,
    close,
  });

  try {
    await expect(
      buildApp({ config, checkoutConfig, paymentLinksConfig, db, logger: false }),
    ).rejects.toBe(failure);
    expect(start).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    const queue = vi.mocked(createApiJobQueue).mock.results.at(-1)?.value;
    expect(queue?.start).toHaveBeenCalledTimes(1);
    expect(queue?.stop).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();
  } finally {
    await db.destroy();
  }
});

describe.skipIf(!process.env.DATABASE_URL)("real database health", () => {
  it("GET /health/db runs a real select 1", async () => {
    const response = await app.inject("/health/db");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});
it("maps application errors and missing routes to stable envelopes", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/v1/_echo",
    payload: { message: "ok" },
    headers: { "idempotency-key": "bad key" },
  });
  expect(response.statusCode).toBe(400);
  expect(response.json().error.code).toBe("validation_error");
  expect((await app.inject("/missing")).json()).toEqual({
    error: { code: "not_found", message: "Route not found" },
  });
});

it("preserves safe envelopes for malformed, oversized, and unsupported requests", async () => {
  const cases = [
    { payload: "{", headers: { "content-type": "application/json" }, expected: 400 },
    {
      payload: { message: "a".repeat(65 * 1024) },
      headers: { "content-type": "application/json" },
      expected: 413,
    },
    {
      payload: "synthetic",
      headers: { "content-type": "application/octet-stream" },
      expected: 415,
    },
  ];
  for (const { payload, headers, expected } of cases) {
    const response = await app.inject({ method: "POST", url: "/v1/_echo", payload, headers });
    expect(response.statusCode).toBe(expected);
    expect(response.json()).toEqual({
      error: { code: "validation_error", message: "Request validation failed" },
    });
  }
});
