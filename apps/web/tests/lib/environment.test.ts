import { describe, expect, it } from "vitest";
import { apiBaseUrlFromEnv, DEVELOPMENT_API_BASE_URL } from "../../src/lib/environment";

describe("public API configuration", () => {
  it("uses the production browser origin when no build override exists", () => {
    expect(apiBaseUrlFromEnv({ NODE_ENV: "production" }, "https://app.example.com")).toBe(
      "https://app.example.com",
    );
  });

  it("preserves an explicit public build override", () => {
    expect(
      apiBaseUrlFromEnv(
        { NODE_ENV: "production", NEXT_PUBLIC_API_BASE_URL: " https://api.example.com " },
        "https://app.example.com",
      ),
    ).toBe("https://api.example.com");
  });

  it("keeps the separate local Fastify origin during development", () => {
    expect(apiBaseUrlFromEnv({ NODE_ENV: "development" }, "http://localhost:5173")).toBe(
      DEVELOPMENT_API_BASE_URL,
    );
  });

  it("does not invent a server-side production API origin", () => {
    expect(() => apiBaseUrlFromEnv({ NODE_ENV: "production" })).toThrow(
      "An API origin is required outside the browser.",
    );
  });
});
