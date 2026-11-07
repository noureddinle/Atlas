import { Value } from "@sinclair/typebox/value";
import { expect, it } from "vitest";
import { ApiErrorResponseSchema } from "./errors.js";
import { IdempotencyHeadersSchema, IdempotencyKeySchema } from "./headers.js";
import { MinorAmountSchema, PositiveMinorAmountSchema } from "./money.js";

it("validates the complete printable ASCII idempotency key range", () => {
  for (const valid of ["synthetic-key", "!~", "a".repeat(255)]) {
    expect(Value.Check(IdempotencyKeySchema, valid)).toBe(true);
  }
  for (const invalid of ["", "has space", "\n", "\u007f", "é", "a".repeat(256), ["duplicate"]]) {
    expect(Value.Check(IdempotencyKeySchema, invalid)).toBe(false);
  }
  expect(Value.Check(IdempotencyHeadersSchema, { origin: "https://example.invalid" })).toBe(true);
});

it("keeps JSON money lossless and rejects floats or decimal amounts", () => {
  for (const valid of ["0", "1", "900719925474099399"])
    expect(Value.Check(MinorAmountSchema, valid)).toBe(true);
  for (const invalid of [1, 0.1, "1.00", "1,5", "-1", "01", "1e3"])
    expect(Value.Check(MinorAmountSchema, invalid)).toBe(false);
  expect(Value.Check(PositiveMinorAmountSchema, "0")).toBe(false);
  expect(Value.Check(PositiveMinorAmountSchema, "1")).toBe(true);
});

it("rejects undocumented error codes and extra response fields", () => {
  expect(
    Value.Check(ApiErrorResponseSchema, {
      error: { code: "validation_error", message: "Invalid input" },
    }),
  ).toBe(true);
  expect(
    Value.Check(ApiErrorResponseSchema, { error: { code: "invented", message: "Invalid input" } }),
  ).toBe(false);
  expect(
    Value.Check(ApiErrorResponseSchema, {
      error: { code: "internal_error", message: "Failed", stack: "private" },
    }),
  ).toBe(false);
});
