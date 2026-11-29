import { describe, expect, it } from "vitest";
import { isValidMoroccanRib, moroccanRibKey } from "../../src/index.js";

// RIBs published by the Ministry of Finance (Bank Al-Maghrib accounts) and
// Attijariwafa bank; each also appears with its MA64 IBAN.
const published = [
  "001810007800020110620221",
  "001810007800020110620318",
  "007780000200100011966066",
];

describe("Moroccan RIB key (BAM Décision 321/W/2018)", () => {
  it("accepts published RIBs and recomputes their keys", () => {
    for (const rib of published) {
      expect(isValidMoroccanRib(rib)).toBe(true);
      expect(moroccanRibKey(rib.slice(0, 22))).toBe(rib.slice(22));
    }
  });

  it("rejects a changed digit, a wrong key, letters and wrong lengths", () => {
    expect(isValidMoroccanRib("001810007810020110620221")).toBe(false);
    expect(isValidMoroccanRib("001810007800020110620222")).toBe(false);
    expect(isValidMoroccanRib("00181000780002011062022A")).toBe(false);
    expect(isValidMoroccanRib("00181000780002011062022")).toBe(false);
    expect(isValidMoroccanRib("0018100078000201106202210")).toBe(false);
  });

  it("never accepts the out-of-range keys a bare mod-97 check would allow", () => {
    // N for which the key is 97: the same digits with key 00 are also ≡ 0 (mod 97).
    let n = 0n;
    while ((n * 100n) % 97n !== 0n) n += 1n;
    const base = n.toString().padStart(22, "0");
    expect(moroccanRibKey(base)).toBe("97");
    expect(isValidMoroccanRib(`${base}97`)).toBe(true);
    expect(isValidMoroccanRib(`${base}00`)).toBe(false);
  });
});
