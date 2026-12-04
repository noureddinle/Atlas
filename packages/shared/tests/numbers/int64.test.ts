import { describe, expect, it } from "vitest";
import { MAX_INT64 } from "../../src/numbers/int64.js";

describe("MAX_INT64", () => {
  it("is the largest signed 64-bit integer (PostgreSQL BIGINT)", () => {
    expect(MAX_INT64).toBe(2n ** 63n - 1n);
    expect(BigInt.asIntN(64, MAX_INT64 + 1n)).toBeLessThan(0n);
  });
});
