import { describe, expect, it } from "vitest";
import { apiContracts, healthContract } from "../../src/index.js";

describe("readiness contract", () => {
  it("publishes every health endpoint exactly once in the central catalogue", () => {
    for (const route of Object.values(healthContract)) {
      expect(
        apiContracts.filter(
          (candidate) => candidate.method === route.method && candidate.url === route.url,
        ),
      ).toEqual([route]);
    }
    expect(healthContract.readiness.method).toBe("GET");
    expect(healthContract.readiness.url).toBe("/health/ready");
  });

  it("accepts only the public success payload", () => {
    const schema = healthContract.readiness.schema.response[200];
    expect(schema.parse({ status: "ok" })).toEqual({ status: "ok" });
    for (const payload of [
      { status: "down" },
      { status: "degraded" },
      { status: "ok", checks: { database: "private-host" } },
    ]) {
      expect(schema.safeParse(payload).success).toBe(false);
    }
  });

  it("exposes only the declared generic unavailable error", () => {
    const schema = healthContract.readiness.schema.response[503];
    const error = { code: "service_unavailable", message: "Service unavailable" };
    expect(schema.parse({ error })).toEqual({ error });
    expect(schema.safeParse({ error: { ...error, code: "database_unavailable" } }).success).toBe(
      false,
    );
    expect(schema.safeParse({ error, checks: { queue: "private connection" } }).success).toBe(
      false,
    );
    expect(schema.safeParse({ error: { ...error, stack: "private-stack" } }).success).toBe(false);
  });
});
