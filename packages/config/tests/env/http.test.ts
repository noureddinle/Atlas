import { describe, expect, it } from "vitest";
import { getConfig } from "../../src/env/load.js";

const env = {
  DATABASE_URL: "postgresql://synthetic:synthetic@localhost/atlas_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-internal-secret-for-tests",
  CHAT_TOOL_SIGNING_KEY: "d".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  BLIND_INDEX_KEY: "c".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
};

describe("HTTP configuration", () => {
  it("sets bounded request and connection reuse defaults without trusting proxies", () => {
    expect(getConfig(env)).toMatchObject({
      API_REQUEST_TIMEOUT_MS: 30_000,
      API_KEEP_ALIVE_TIMEOUT_MS: 72_000,
      API_MAX_REQUESTS_PER_SOCKET: 1_000,
      API_TRUSTED_PROXIES: [],
    });
  });

  it("coerces explicit HTTP limits and trims individual proxy addresses", () => {
    expect(
      getConfig({
        ...env,
        API_REQUEST_TIMEOUT_MS: "12000",
        API_KEEP_ALIVE_TIMEOUT_MS: "45000",
        API_MAX_REQUESTS_PER_SOCKET: "250",
        API_TRUSTED_PROXIES: " 127.0.0.1, 10.20.0.0/24, ::1, 2001:db8::/64 ",
      }),
    ).toMatchObject({
      API_REQUEST_TIMEOUT_MS: 12_000,
      API_KEEP_ALIVE_TIMEOUT_MS: 45_000,
      API_MAX_REQUESTS_PER_SOCKET: 250,
      API_TRUSTED_PROXIES: ["127.0.0.1", "10.20.0.0/24", "::1", "2001:db8::/64"],
    });
  });

  it.each(["", "  "])("disables proxy trust for an empty setting %j", (value) => {
    expect(getConfig({ ...env, API_TRUSTED_PROXIES: value }).API_TRUSTED_PROXIES).toEqual([]);
  });

  it.each([
    "true",
    "false",
    "1",
    "*",
    "loopback",
    "proxy.example.invalid",
    "0.0.0.0/0",
    "::/0",
    "0:0:0:0:0:0:0:0/0",
    "192.0.2.0/33",
    "127.0.0.1,",
  ])("rejects ambiguous, malformed or unrestricted proxy trust %j", (value) => {
    expect(() => getConfig({ ...env, API_TRUSTED_PROXIES: value })).toThrow(/API_TRUSTED_PROXIES/);
  });

  it("rejects an oversized proxy allowlist", () => {
    expect(() =>
      getConfig({ ...env, API_TRUSTED_PROXIES: Array(33).fill("127.0.0.1").join(",") }),
    ).toThrow(/API_TRUSTED_PROXIES/);
  });

  it.each([
    ["API_REQUEST_TIMEOUT_MS", "0"],
    ["API_KEEP_ALIVE_TIMEOUT_MS", "0"],
    ["API_MAX_REQUESTS_PER_SOCKET", "0"],
    ["API_REQUEST_TIMEOUT_MS", "120001"],
    ["API_KEEP_ALIVE_TIMEOUT_MS", "120001"],
    ["API_MAX_REQUESTS_PER_SOCKET", "10001"],
    ["API_REQUEST_TIMEOUT_MS", "NaN"],
    ["API_KEEP_ALIVE_TIMEOUT_MS", "Infinity"],
    ["API_MAX_REQUESTS_PER_SOCKET", "1.5"],
  ])("rejects invalid %s=%s before startup", (key, value) => {
    expect(() => getConfig({ ...env, [key]: value })).toThrow(key);
  });
});

describe("SSE concurrency settings", () => {
  it("provides bounded default budgets and coerces explicit overrides", () => {
    expect(getConfig(env)).toMatchObject({
      API_SSE_MAX_CONNECTIONS_PER_MERCHANT: 20,
      API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL: 5,
      API_SSE_MAX_CONNECTIONS_PER_CHECKOUT: 3,
      API_SSE_MAX_CONNECTIONS_PER_IP: 20,
    });
    expect(
      getConfig({ ...env, API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL: "7" })
        .API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL,
    ).toBe(7);
  });

  it.each([
    "API_SSE_MAX_CONNECTIONS_PER_MERCHANT",
    "API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL",
    "API_SSE_MAX_CONNECTIONS_PER_CHECKOUT",
    "API_SSE_MAX_CONNECTIONS_PER_IP",
  ])("rejects disabled, nonnumeric and excessive %s", (key) => {
    for (const value of ["0", "-1", "1.5", "NaN", "1001"]) {
      expect(() => getConfig({ ...env, [key]: value })).toThrow(key);
    }
  });
});
