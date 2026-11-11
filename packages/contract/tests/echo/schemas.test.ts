import { expect, expectTypeOf, it } from "vitest";
import { type EchoBody, EchoBodySchema } from "../../src/echo/requests.js";
import { type EchoResponse, EchoResponseSchema } from "../../src/echo/responses.js";

it("requires a bounded message and rejects unrecognized fields", () => {
  expect(EchoBodySchema.safeParse({ message: "synthetic" }).success).toBe(true);
  for (const invalid of [
    {},
    { message: "" },
    { message: "a".repeat(1001) },
    { message: 1 },
    { message: "ok", extra: true },
  ]) {
    expect(EchoBodySchema.safeParse(invalid).success).toBe(false);
  }
  expectTypeOf<EchoBody>().toEqualTypeOf<{ message: string }>();
  expectTypeOf<EchoResponse>().toEqualTypeOf<{ message: string }>();
});

it("rejects unexpected response fields instead of silently exposing them", () => {
  expect(EchoResponseSchema.safeParse({ message: "synthetic", secret: "private" }).success).toBe(
    false,
  );
});
