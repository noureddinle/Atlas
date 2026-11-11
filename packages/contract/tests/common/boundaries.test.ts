import { expect, it } from "vitest";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../../src/common/headers.js";
import { PaginationQuerySchema } from "../../src/common/pagination.js";
import { MerchantModeParamsSchema } from "../../src/common/params.js";
import { HttpsUrlSchema } from "../../src/common/text.js";
import { id } from "../support/fixtures.js";

it("keeps query numbers explicit and rejects ambiguous coercion", () => {
  for (const limit of ["1", "50", "100"])
    expect(PaginationQuerySchema.parse({ limit })).toEqual({ limit });
  for (const limit of [0, 50, "0", "01", "101", "1.0", "1e2", " 50", true, ["50"]]) {
    expect(PaginationQuerySchema.safeParse({ limit }).success).toBe(false);
  }
  expect(PaginationQuerySchema.safeParse({ cursor: "a".repeat(513) }).success).toBe(false);
  expect(PaginationQuerySchema.safeParse({ status: "invented" }).success).toBe(false);
});

it("accepts transport headers while requiring credentials and mutation idempotency", () => {
  const headers = {
    authorization: "Bearer synthetic-session-token",
    origin: "https://example.invalid",
    "idempotency-key": "synthetic-key",
  };
  expect(AuthenticatedMutationHeadersSchema.parse(headers)).toEqual(headers);
  expect(
    AuthenticatedMutationHeadersSchema.safeParse({ authorization: headers.authorization }).success,
  ).toBe(false);
  expect(AuthorizationHeadersSchema.safeParse({ authorization: "Basic synthetic" }).success).toBe(
    false,
  );
  expect(MerchantModeParamsSchema.safeParse({ merchantId: id, mode: "test" }).success).toBe(true);
  expect(MerchantModeParamsSchema.safeParse({ merchantId: id, mode: "production" }).success).toBe(
    false,
  );
});

it("rejects unsafe URL syntax without throwing on malformed input", () => {
  expect(HttpsUrlSchema.safeParse("https://hooks.example.invalid/events").success).toBe(true);
  for (const url of [
    "invalid",
    "javascript:alert(1)",
    "file:///private",
    "http://hooks.example.invalid/events",
    "https://user:password@hooks.example.invalid/events",
  ]) {
    expect(() => HttpsUrlSchema.safeParse(url)).not.toThrow();
    expect(HttpsUrlSchema.safeParse(url).success).toBe(false);
  }
});
