import { describe, expect, it } from "vitest";
import { getVerificationConfig } from "../../src/env/verifications.js";

describe("hosted verification configuration", () => {
  it("defaults to disabled instead of silently verifying through a mock", () => {
    expect(getVerificationConfig({}).VERIFICATION_PROVIDER).toBe("disabled");
  });
  it("requires explicit provider credentials", () => {
    expect(() => getVerificationConfig({ VERIFICATION_PROVIDER: "vove" })).toThrow();
  });
  it("rejects production environment or origins", () => {
    expect(() => getVerificationConfig({ VOVE_ENVIRONMENT: "Production" })).toThrow();
    expect(() => getVerificationConfig({ VOVE_API_URL: "https://api.voveid.com" })).toThrow();
  });
});
