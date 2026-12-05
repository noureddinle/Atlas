import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp, type WebhooksApp } from "../../../src/app/index.js";
import { testConfig } from "../../support/config.js";
import { stubJobQueue } from "../../support/queue.js";

const apps: WebhooksApp[] = [];

async function start(overrides: { DATABASE_URL?: string } = {}) {
  const app = await buildApp({ config: { ...testConfig, ...overrides }, logger: false });
  apps.push(app);
  return app;
}

beforeEach(() => {
  stubJobQueue();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.restoreAllMocks();
});

describe("health routes", () => {
  it("reports alive without the database", async () => {
    const app = await start();
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("reports not ready without the database", async () => {
    const app = await start();
    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      error: { code: "service_unavailable", message: "Service unavailable" },
    });
  });

  it.skipIf(!process.env.DATABASE_URL)("reports ready with the database", async () => {
    const app = await start({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});
