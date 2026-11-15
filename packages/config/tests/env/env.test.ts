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
  it("includes validated browser-session settings with the existing lifetimes", () => {
    expect(getConfig(env)).toMatchObject({
      AUTH_SESSION_IDLE_TTL_SECONDS: 1800,
      AUTH_SESSION_ABSOLUTE_TTL_SECONDS: 86400,
      AUTH_COOKIE_SAME_SITE: "lax",
    });
    expect(
      getConfig({
        ...env,
        AUTH_SESSION_IDLE_TTL_SECONDS: "600",
        AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "3600",
        AUTH_COOKIE_SAME_SITE: "strict",
      }),
    ).toMatchObject({
      AUTH_SESSION_IDLE_TTL_SECONDS: 600,
      AUTH_SESSION_ABSOLUTE_TTL_SECONDS: 3600,
      AUTH_COOKIE_SAME_SITE: "strict",
    });
  });
  it.each([
    { AUTH_SESSION_IDLE_TTL_SECONDS: "0" },
    { AUTH_SESSION_IDLE_TTL_SECONDS: "3600", AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "600" },
    { AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "2592001" },
    { AUTH_COOKIE_SAME_SITE: "unsupported" },
  ])("rejects invalid browser-session settings %o", (settings) => {
    expect(() => getConfig({ ...env, ...settings })).toThrow("Invalid environment");
  });
  it("requires HTTPS for the production web origin", () => {
    expect(() =>
      getConfig({
        ...env,
        NODE_ENV: "production",
        CRYPTO_KEY_PROVIDER: "gcp-kms",
        GCP_KMS_KEY_NAME: "projects/synthetic/locations/global/keyRings/auth/cryptoKeys/session",
      }),
    ).toThrow("HTTPS WEB_ORIGIN");
  });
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
