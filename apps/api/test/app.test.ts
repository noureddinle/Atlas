import { getConfig } from "@software/config";
import { createDatabase } from "@software/db";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

const config = getConfig({
  DATABASE_URL:
    process.env.DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret",
  ENCRYPTION_KEY: "a".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});
const app = await buildApp({ config, logger: false });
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
it("returns a safe error envelope for an unavailable database", async () => {
  const unavailable = createDatabase({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
  });
  const isolated = await buildApp({ config, db: unavailable, logger: false });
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

it("generates OpenAPI from the same strict Zod request and response schemas", () => {
  expect(app.swagger()).toMatchObject({
    openapi: "3.1.0",
    paths: {
      "/health": {
        get: {
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    additionalProperties: false,
                    properties: { status: { type: "string", enum: ["ok"] } },
                  },
                },
              },
            },
          },
        },
      },
      "/health/db": {
        get: {
          responses: {
            "503": {
              content: {
                "application/json": {
                  schema: {
                    properties: {
                      error: {
                        properties: {
                          code: { enum: ["database_unavailable"] },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/v1/_echo": {
        post: {
          parameters: [
            {
              in: "header",
              name: "idempotency-key",
              required: false,
              schema: { type: "string", pattern: "^[!-~]{1,255}$" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["message"],
                  properties: { message: { type: "string", minLength: 1, maxLength: 1000 } },
                },
              },
            },
          },
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    additionalProperties: false,
                    required: ["message"],
                    properties: { message: { type: "string", minLength: 1, maxLength: 1000 } },
                  },
                },
              },
            },
            "400": {
              content: {
                "application/json": {
                  schema: {
                    properties: {
                      error: {
                        additionalProperties: false,
                        properties: { code: { enum: ["validation_error"] } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
});
