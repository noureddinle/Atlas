import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlindIndexer, deriveKey, hmacSha256, normalizers, sha256 } from "../src/index.js";

describe("HMAC-SHA256 (RFC 4231 test vectors)", () => {
  it("test case 1", () => {
    const key = Buffer.alloc(20, 0x0b);
    expect(hmacSha256(key, "Hi There")).toBe(
      "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
    );
  });

  it("test case 2", () => {
    expect(hmacSha256("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });

  it("sha256 of 'abc'", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("deriveKey (HKDF)", () => {
  it("is deterministic per info and independent across infos", () => {
    const master = randomBytes(32);
    expect(deriveKey(master, "a").equals(deriveKey(master, "a"))).toBe(true);
    expect(deriveKey(master, "a").equals(deriveKey(master, "b"))).toBe(false);
  });

  it("rejects short master keys", () => {
    expect(() => deriveKey(randomBytes(16), "a")).toThrow();
  });
});

describe("BlindIndexer", () => {
  const key = randomBytes(32);
  const idx = new BlindIndexer({ key });

  it("is deterministic and versioned", () => {
    const a = idx.index("007780000123456789012345", "rib", normalizers.digits);
    const b = idx.index("007 780 000123456789012345", "rib", normalizers.digits);
    expect(a).toBe(b);
    expect(a).toMatch(/^bi1_[A-Za-z0-9_-]{43}$/);
  });

  it("separates contexts and keys", () => {
    const v = "salma@example.com";
    expect(idx.index(v, "email")).not.toBe(idx.index(v, "login_email"));
    expect(new BlindIndexer({ key: randomBytes(32) }).index(v, "email")).not.toBe(
      idx.index(v, "email"),
    );
  });

  it("does not contain the value", () => {
    expect(idx.index("007780000123456789012345", "rib")).not.toContain("0077800");
  });

  it("rejects empty values after normalization", () => {
    expect(() => idx.index("--", "rib", normalizers.digits)).toThrow();
  });
});

describe("normalizers", () => {
  it("normalizes every spelling of a Moroccan number to one value", () => {
    for (const v of [
      "06 12 34 56 78",
      "0612345678",
      "612345678",
      "+212 612-345-678",
      "+212 0612345678",
      "212612345678",
      "2120612345678",
      "00212612345678",
      "00212 0612345678",
    ]) {
      expect(normalizers.phoneMA(v)).toBe("+212612345678");
    }
  });

  it("rejects anything that is not a Moroccan number", () => {
    for (const v of ["12345", "+33612345678", "0812345678", "06123456789", "", "abc"]) {
      expect(() => normalizers.phoneMA(v)).toThrow();
    }
  });

  it("rejects a missing context", () => {
    const idx = new BlindIndexer({ key: randomBytes(32) });
    expect(() => idx.index("x", undefined as unknown as string)).toThrow();
  });

  it("normalizes emails and names", () => {
    expect(normalizers.email("  Salma@Example.COM ")).toBe("salma@example.com");
    expect(normalizers.name("  salma   el amrani ")).toBe("SALMA EL AMRANI");
  });
});
