import { healthContract } from "@atlas/contract";
import { createDatabase } from "@atlas/db";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerMiddleware } from "../../../src/middleware/index.js";
import { healthRoutes } from "../../../src/modules/health/index.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";

const db = createDatabase({ DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused" });
const databaseCheck = vi.spyOn(db.getExecutor(), "executeQuery");
const isReady = vi.fn<() => Promise<boolean>>();
const authenticate = vi.fn();
const hash = vi.fn();
const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();

beforeAll(async () => {
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  registerMiddleware(app, {
    db,
    sessions: { authenticate },
    apiKeyHasher: { hash },
  });
  await app.register(healthRoutes, { db, service: { isReady } });
  await app.ready();
});
beforeEach(() => {
  vi.resetAllMocks();
  databaseCheck.mockResolvedValue({ rows: [] });
  isReady.mockResolvedValue(true);
});
afterAll(async () => {
  try {
    await app.close();
  } finally {
    vi.restoreAllMocks();
    await db.destroy();
  }
});

describe("readiness HTTP boundary", () => {
  it("returns the declared success response without exposing dependency diagnostics", async () => {
    const response = await app.inject("/health/ready");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(healthContract.readiness.schema.response[200].parse(response.json())).toEqual({
      status: "ok",
    });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(authenticate).not.toHaveBeenCalled();
    expect(hash).not.toHaveBeenCalled();
  });

  it("returns a generic, non-cacheable 503 when unavailable", async () => {
    isReady.mockResolvedValue(false);
    const response = await app.inject("/health/ready");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: { code: "service_unavailable", message: "Service unavailable" },
    });
    expect(healthContract.readiness.schema.response[503].safeParse(response.json()).success).toBe(
      true,
    );
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["www-authenticate"]).toBeUndefined();
  });

  it.each([true, false])("keeps HEAD public and body-free when readiness is %s", async (ready) => {
    isReady.mockResolvedValue(ready);
    const response = await app.inject({ method: "HEAD", url: "/health/ready" });
    expect(response.statusCode).toBe(ready ? 200 : 503);
    expect(response.body).toBe("");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("does not cache readiness between requests", async () => {
    isReady.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect((await app.inject("/health/ready")).statusCode).toBe(503);
    expect((await app.inject("/health/ready")).statusCode).toBe(200);
    expect(isReady).toHaveBeenCalledTimes(2);
  });

  it("hides unexpected error details behind the existing safe error handler", async () => {
    isReady.mockRejectedValue(new Error("private-db.internal password=private-marker"));
    const response = await app.inject("/health/ready");
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe("internal_error");
    expect(response.body).not.toContain("private-marker");
    expect(response.body).not.toContain("private-db.internal");
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("serves liveness independently of failing dependencies", async () => {
    databaseCheck.mockRejectedValue(new Error("Database unavailable"));
    isReady.mockResolvedValue(false);
    const response = await app.inject("/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(databaseCheck).not.toHaveBeenCalled();
    expect(isReady).not.toHaveBeenCalled();
  });

  it("preserves the existing database health response", async () => {
    databaseCheck.mockRejectedValue(new Error("private connection details"));
    const response = await app.inject("/health/db");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: { code: "database_unavailable", message: "Database unavailable" },
    });
    expect(isReady).not.toHaveBeenCalled();
  });
});
