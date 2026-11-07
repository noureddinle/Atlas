import { Value } from "@sinclair/typebox/value";
import { expect, expectTypeOf, it } from "vitest";
import { type EchoBody, EchoBodySchema } from "./dto.js";

it("requires a bounded message and rejects unrecognized fields", () => {
  expect(Value.Check(EchoBodySchema, { message: "synthetic" })).toBe(true);
  for (const invalid of [
    {},
    { message: "" },
    { message: "a".repeat(1001) },
    { message: 1 },
    { message: "ok", extra: true },
  ]) {
    expect(Value.Check(EchoBodySchema, invalid)).toBe(false);
  }
  expectTypeOf<EchoBody>().toEqualTypeOf<{ message: string }>();
});
