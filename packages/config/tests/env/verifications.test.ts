import { describe, expect, it } from "vitest";
import { getVerificationConfig } from "../../src/env/verifications.js";

describe("hosted verification configuration", () => {
  it("defaults to disabled instead of silently verifying through a mock", () => {
    expect(getVerificationConfig({}).VERIFICATION_PROVIDER).toBe("disabled");
  });
  it("requires explicit provider credentials", () => {
    expect(() => getVerificationConfig({ VERIFICATION_PROVIDER: "vove" })).toThrow();
  });
  it.each([
    ["Sandbox", "sandbox", "https://api.voveid.net", "https://web.voveid.net"],
    ["Production", "production", "https://api.voveid.com", "https://web.voveid.com"],
  ] as const)("resolves matching origins for %s", (environment, normalized, apiUrl, webUrl) => {
    const config = getVerificationConfig({ VOVE_ENVIRONMENT: environment });
    expect(config).toMatchObject({
      providerEnvironment: normalized,
      VOVE_API_URL: apiUrl,
      VOVE_WEB_URL: webUrl,
    });
    expect(
      getVerificationConfig({
        VOVE_ENVIRONMENT: environment,
        VOVE_API_URL: apiUrl,
        VOVE_WEB_URL: webUrl,
      }),
    ).toEqual(config);
  });
  it("defaults the provider environment to Sandbox", () => {
    expect(getVerificationConfig({})).toMatchObject({
      VOVE_ENVIRONMENT: "Sandbox",
      providerEnvironment: "sandbox",
    });
  });
  it.each([
    { VOVE_ENVIRONMENT: "Production", VOVE_API_URL: "https://api.voveid.net" },
    { VOVE_ENVIRONMENT: "Sandbox", VOVE_WEB_URL: "https://web.voveid.com" },
    { VOVE_ENVIRONMENT: "Sandbox", VOVE_API_URL: "https://untrusted.invalid" },
  ])("rejects mixed or untrusted origins: %j", (env) => {
    expect(() => getVerificationConfig(env)).toThrow();
  });
  it("accepts an explicitly configured production provider", () => {
    expect(
      getVerificationConfig({
        VOVE_ENVIRONMENT: "Production",
        VERIFICATION_PROVIDER: "vove",
        VOVE_API_KEY: "synthetic-production-key",
        VOVE_PUBLIC_KEY: "synthetic-public-key",
        VOVE_WEBHOOK_SECRET: "synthetic-secret",
      }).providerEnvironment,
    ).toBe("production");
  });
  it("does not label mock evidence as production", () => {
    expect(() =>
      getVerificationConfig({ VERIFICATION_PROVIDER: "mock", VOVE_ENVIRONMENT: "Production" }),
    ).toThrow();
  });
});
