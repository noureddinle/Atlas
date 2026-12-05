import type { WebhooksConfig } from "@atlas/config";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp, type WebhooksApp } from "../../../src/app/index.js";

const config: WebhooksConfig = {
  DATABASE_URL: "postgresql://atlas:atlas@127.0.0.1:1/atlas",
  PORT: 3001,
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  PUBSUB_PUSH_AUTH: "none",
};

const apps: WebhooksApp[] = [];

async function start(overrides: { DATABASE_URL?: string } = {}) {
  const app = await buildApp({ config: { ...config, ...overrides }, logger: false });
  apps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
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
