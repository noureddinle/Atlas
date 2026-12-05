import { describe, expect, it } from "vitest";
import { getWebhooksConfig } from "../../src/env/load.js";

const DATABASE_URL = "postgresql://atlas:atlas@localhost:5432/atlas";

describe("webhooks service configuration", () => {
  it("needs only a database and defaults the rest", () => {
    expect(getWebhooksConfig({ DATABASE_URL })).toEqual({
      DATABASE_URL,
      PORT: 3000,
      NODE_ENV: "development",
      LOG_LEVEL: "info",
    });
  });

  it("ignores settings that belong to other applications", () => {
    expect(
      getWebhooksConfig({ DATABASE_URL, PORT: "8080", AI_SERVICE_SECRET: "not-read-here" }),
    ).toEqual({ DATABASE_URL, PORT: 8080, NODE_ENV: "development", LOG_LEVEL: "info" });
  });

  it.each([
    [{}, "DATABASE_URL"],
    [{ DATABASE_URL: "https://example.invalid" }, "DATABASE_URL"],
    [{ DATABASE_URL, PORT: "0" }, "PORT"],
    [{ DATABASE_URL, LOG_LEVEL: "verbose" }, "LOG_LEVEL"],
  ])("rejects %j", (env, field) => {
    expect(() => getWebhooksConfig(env)).toThrow(field);
  });
});