import { describe, expect, it, vi } from "vitest";
import { resolveClientOptions, resolveTimeoutMs } from "../src/client/config.js";
import type { AtlasClientOptions } from "../src/client/options.js";

const options = {
  baseUrl: "https://api.example.invalid",
  apiKey: `sk_${"a".repeat(32)}`,
  merchantId: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
  fetch: vi.fn<typeof fetch>(),
};

describe("SDK client configuration", () => {
  it("normalizes the API origin and merchant UUID", () => {
    expect(resolveClientOptions({ ...options, baseUrl: `${options.baseUrl}/` })).toMatchObject({
      baseUrl: options.baseUrl,
      merchantId: options.merchantId.toLowerCase(),
      timeoutMs: 30_000,
    });
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"])(
    "allows local development origin %s",
    (baseUrl) => expect(resolveClientOptions({ ...options, baseUrl }).baseUrl).toBe(baseUrl),
  );

  it.each([
    "http://api.example.invalid",
    "ftp://api.example.invalid",
    "not-a-url",
    "https://user:password@api.example.invalid",
    "https://api.example.invalid/v1",
    "https://api.example.invalid/?key=private",
    "https://api.example.invalid/#private",
  ])("rejects an unsafe API origin %s", (baseUrl) => {
    expect(() => resolveClientOptions({ ...options, baseUrl })).toThrow(TypeError);
  });

  it.each(["", "sk key", "key\nheader", "clé"])("rejects unsafe API key %j", (apiKey) => {
    expect(() => resolveClientOptions({ ...options, apiKey })).toThrow(TypeError);
  });

  it("rejects a malformed merchant ID and missing configuration", () => {
    expect(() => resolveClientOptions({ ...options, merchantId: "../other" })).toThrow(TypeError);
    expect(() => resolveClientOptions(undefined as unknown as AtlasClientOptions)).toThrow(
      TypeError,
    );
  });

  it.each([0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])(
    "rejects invalid timeout %s",
    (value) => expect(() => resolveTimeoutMs(value)).toThrow(RangeError),
  );
});
