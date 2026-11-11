import { expect, it } from "vitest";
import { ApiErrorResponseSchema } from "../../src/common/errors.js";
import { IdempotencyHeadersSchema, IdempotencyKeySchema } from "../../src/common/headers.js";
import { MinorAmountSchema, PositiveMinorAmountSchema } from "../../src/common/money.js";

it("validates the complete printable ASCII idempotency key range", () => {
  for (const valid of ["synthetic-key", "!~", "a".repeat(255)]) {
    expect(IdempotencyKeySchema.safeParse(valid).success).toBe(true);
  }
  for (const invalid of ["", "has space", "\n", "\u007f", "é", "a".repeat(256), ["duplicate"]]) {
    expect(IdempotencyKeySchema.safeParse(invalid).success).toBe(false);
  }
  expect(IdempotencyHeadersSchema.safeParse({ origin: "https://example.invalid" }).success).toBe(
    true,
  );
});

it("keeps JSON money lossless and rejects floats or decimal amounts", () => {
  for (const valid of ["0", "1", "900719925474099399"])
    expect(MinorAmountSchema.safeParse(valid).success).toBe(true);
  for (const invalid of [1, 0.1, "1.00", "1,5", "-1", "01", "1e3"])
    expect(MinorAmountSchema.safeParse(invalid).success).toBe(false);
  expect(PositiveMinorAmountSchema.safeParse("0").success).toBe(false);
  expect(PositiveMinorAmountSchema.safeParse("1").success).toBe(true);
});

it("rejects undocumented error codes and extra response fields", () => {
  expect(
    ApiErrorResponseSchema.safeParse({
      error: { code: "validation_error", message: "Invalid input" },
    }).success,
  ).toBe(true);
  for (const invalid of [
    { error: { code: "invented", message: "Invalid input" } },
    { error: { code: "internal_error", message: "Failed", stack: "private" } },
    { error: { code: "internal_error", message: "Failed" }, private: true },
  ]) {
    expect(ApiErrorResponseSchema.safeParse(invalid).success).toBe(false);
  }
});
