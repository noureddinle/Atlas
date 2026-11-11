import { describe, expect, it } from "vitest";
import { addMinor, assertPositiveMinor, formatMAD, toMinor } from "../../src/money/amount.js";

describe("integer centimes", () => {
  it.each([
    ["299.50", 29950n],
    ["0.1", 10n],
    ["0.01", 1n],
    ["0", 0n],
    ["1", 100n],
    ["001.05", 105n],
    ["9007199254740993.99", 900719925474099399n],
  ])("parses %s exactly", (decimal, expected) => {
    expect(toMinor(decimal)).toBe(expected);
  });

  it.each([
    "1,5",
    "-1",
    "-0.01",
    "1.001",
    "",
    " ",
    " 1",
    "1 ",
    ".5",
    "1.",
    "+1",
    "1e3",
    "Infinity",
    "NaN",
    "1.2.3",
  ])("rejects invalid decimal %s", (value) => {
    expect(() => toMinor(value)).toThrow(RangeError);
  });
  it("adds without precision loss", () => {
    expect(addMinor(toMinor("0.1"), toMinor("0.2"))).toBe(30n);
    expect(addMinor(900719925474099399n, 1n)).toBe(900719925474099400n);
    expect(addMinor()).toBe(0n);
    expect(addMinor(10n, -1n)).toBe(9n);
  });
  it("validates positive bigint amounts at runtime", () => {
    expect(() => assertPositiveMinor(1n)).not.toThrow();
    for (const amount of [0n, -1n]) expect(() => assertPositiveMinor(amount)).toThrow(RangeError);
    // @ts-expect-error Number amounts must also be rejected at runtime.
    expect(() => assertPositiveMinor(1)).toThrow(TypeError);
    // @ts-expect-error Never silently mix number and bigint amounts.
    expect(() => addMinor(1)).toThrow(TypeError);
    // @ts-expect-error Number amounts must also be rejected by the formatter.
    expect(() => formatMAD(1)).toThrow(TypeError);
  });
  it("formats whole and fractional amounts without Number conversion", () => {
    expect(formatMAD(29950n, "en-US")).toMatch(/MAD\s*299\.50/);
    expect(formatMAD(1n, "en-US")).toMatch(/MAD\s*0\.01/);
    expect(formatMAD(0n, "en-US")).toMatch(/MAD\s*0\.00/);
    expect(formatMAD(-1n, "en-US")).toMatch(/-MAD\s*0\.01/);
    expect(formatMAD(900719925474099399n, "en-US")).toContain("9,007,199,254,740,993.99");
    expect(formatMAD(150n, "fr-FR")).toContain("1,50");
    expect(formatMAD(150n)).toContain("1,50");
    expect(formatMAD(150n, "ar-MA")).toBeTruthy();
  });
});
