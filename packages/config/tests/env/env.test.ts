import { describe, expect, it } from "vitest";
import { getConfig } from "../../src/env/load.js";

const env = {
  DATABASE_URL: "postgresql://synthetic:synthetic@localhost/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-internal-secret-for-tests",
  ASSISTANT_TOOL_SIGNING_KEY: "d".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  BLIND_INDEX_KEY: "c".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
};
describe("configuration", () => {
  it("validates and coerces environment values", () => {
    expect(getConfig({ ...env, PORT: "3001" })).toMatchObject({ PORT: 3001, LOG_LEVEL: "info" });
  });
  it("fails fast without echoing secret values", () => {
    expect(() => getConfig({ AI_SERVICE_SECRET: "do-not-log" })).toThrow(/DATABASE_URL/);
    expect(() => getConfig({ AI_SERVICE_SECRET: "do-not-log" })).not.toThrow(/do-not-log/);
  });
  it.each([
    { PORT: "0" },
    { DATABASE_URL: "https://example.invalid" },
    { WEB_ORIGIN: "http://localhost:5173/" },
    { ENCRYPTION_KEY: "bad" },
  ])("rejects invalid config %o", (invalid) => {
    expect(() => getConfig({ ...env, ...invalid })).toThrow("Invalid environment");
  });
  it("rejects deployed placeholder secrets", () => {
    expect(() =>
      getConfig({ ...env, NODE_ENV: "production", ENCRYPTION_KEY: "0".repeat(64) }),
    ).toThrow("replace development secrets");
  });
});
