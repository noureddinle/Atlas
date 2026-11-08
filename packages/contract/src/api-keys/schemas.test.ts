import { expect, it } from "vitest";
import { apiKey } from "../../test/fixtures.js";
import { CreateApiKeyBodySchema } from "./requests.js";
import { CreateApiKeyResponseSchema } from "./responses.js";
import { ApiKeySchema } from "./schemas.js";

it("requires explicit unique permissions and a bounded expiry", () => {
  const body = { label: "Synthetic", permissions: ["payments:read"], ttlSeconds: 3600 };
  expect(CreateApiKeyBodySchema.parse(body)).toEqual(body);
  for (const permissions of [[], ["admin:*"], ["payments:read", "payments:read"]]) {
    expect(CreateApiKeyBodySchema.safeParse({ ...body, permissions }).success).toBe(false);
  }
  expect(CreateApiKeyBodySchema.safeParse({ ...body, ttlSeconds: 0 }).success).toBe(false);
  expect(CreateApiKeyBodySchema.safeParse({ ...body, keyHash: "private" }).success).toBe(false);
});

it("separates the one-time API key secret from ordinary key metadata", () => {
  const secret = `sk_test_${"a".repeat(32)}`;
  expect(ApiKeySchema.parse(apiKey)).toEqual(apiKey);
  expect(ApiKeySchema.safeParse({ ...apiKey, secret }).success).toBe(false);
  expect(CreateApiKeyResponseSchema.safeParse({ apiKey, secret }).success).toBe(true);
});
