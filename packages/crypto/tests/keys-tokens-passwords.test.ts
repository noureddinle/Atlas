import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ApiKeyHasher,
  createSecretToken,
  generateId,
  generateNumericCode,
  maskEmail,
  maskPhone,
  maskRib,
  maskTail,
  OtpService,
  PasswordHasher,
  parseApiKey,
  randomBase62,
  randomToken,
  safeEqual,
  verifySecretToken,
} from "../src/index.js";

describe("API keys", () => {
  const hasher = new ApiKeyHasher(randomBytes(32));

  it("generates keys in the expected format", () => {
    const k = hasher.generate("sk", "live");
    expect(k.key).toMatch(/^sk_live_[0-9A-Za-z]{32}$/);
    expect(k.prefix).toBe(k.key.slice(0, 16));
    expect(k.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(k.hash).not.toContain(k.key);
  });

  it("verifies the right key and rejects others", () => {
    const k = hasher.generate("sk", "test");
    expect(hasher.verify(k.key, k.hash)).toBe(true);
    expect(hasher.verify(hasher.generate("sk", "test").key, k.hash)).toBe(false);
    expect(hasher.verify("not-a-key", k.hash)).toBe(false);
  });

  it("hashes differ with a different pepper", () => {
    const k = hasher.generate("pk", "test");
    expect(new ApiKeyHasher(randomBytes(32)).verify(k.key, k.hash)).toBe(false);
  });

  it("parses keys", () => {
    const k = hasher.generate("pk", "live");
    expect(parseApiKey(k.key)).toEqual({ type: "pk", mode: "live", prefix: k.prefix });
    expect(parseApiKey("sk_prod_abc")).toBeNull();
    expect(parseApiKey("sk_live_" + "a".repeat(31))).toBeNull();
  });

  it("rejects weak peppers", () => {
    expect(() => new ApiKeyHasher(randomBytes(16))).toThrow();
  });
});

describe("secret tokens", () => {
  it("creates and verifies hashed tokens", () => {
    const t = createSecretToken("cs");
    expect(t.token).toMatch(/^cs_[A-Za-z0-9_-]{43}$/);
    expect(verifySecretToken(t.token, t.hash)).toBe(true);
    expect(verifySecretToken(createSecretToken("cs").token, t.hash)).toBe(false);
    expect(verifySecretToken("", t.hash)).toBe(false);
  });
});

describe("OTP", () => {
  const otp = new OtpService(randomBytes(32));

  it("creates numeric codes bound to purpose and subject", () => {
    const { code, hash } = otp.create("payout_confirm", "po_123");
    expect(code).toMatch(/^\d{6}$/);
    expect(otp.verify("payout_confirm", "po_123", code, hash)).toBe(true);
    expect(otp.verify("payout_confirm", "po_999", code, hash)).toBe(false);
    expect(otp.verify("login", "po_123", code, hash)).toBe(false);
    expect(otp.verify("payout_confirm", "po_123", "abc", hash)).toBe(false);
  });
});

describe("passwords (argon2id)", () => {
  const hasher = new PasswordHasher();

  it("hashes and verifies", async () => {
    const h = await hasher.hash("correct horse battery staple");
    expect(h.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(await hasher.verify(h, "correct horse battery staple")).toBe(true);
    expect(await hasher.verify(h, "wrong password!!")).toBe(false);
  });

  it("never throws on bad input during verify", async () => {
    expect(await hasher.verify("not-a-hash", "whatever123")).toBe(false);
    expect(await hasher.verify("$argon2id$garbage", "whatever123")).toBe(false);
  });

  it("enforces length limits on hash", async () => {
    await expect(hasher.hash("short")).rejects.toThrow();
    await expect(hasher.hash("x".repeat(1025))).rejects.toThrow();
  });

  it("detects hashes that need rehashing", async () => {
    const h = await hasher.hash("correct horse battery staple");
    expect(hasher.needsRehash(h)).toBe(false);
    const stronger = new PasswordHasher({ policy: { timeCost: 3 } });
    expect(stronger.needsRehash(h)).toBe(true);
    expect(hasher.needsRehash("garbage")).toBe(true);
  });

  it("supports a pepper", async () => {
    const pepper = randomBytes(32);
    const peppered = new PasswordHasher({ pepper });
    const h = await peppered.hash("correct horse battery staple");
    expect(await peppered.verify(h, "correct horse battery staple")).toBe(true);
    expect(await hasher.verify(h, "correct horse battery staple")).toBe(false);
  });

  it("refuses policies below the OWASP minimums", () => {
    expect(() => new PasswordHasher({ policy: { memoryCost: 1024 } })).toThrow();
    expect(() => new PasswordHasher({ policy: { timeCost: 1 } })).toThrow(); // 19 MiB needs t ≥ 2
    expect(() => new PasswordHasher({ policy: { memoryCost: 47_104, timeCost: 1 } })).not.toThrow();
    expect(() => new PasswordHasher({ policy: { memoryCost: 12_288, timeCost: 3 } })).not.toThrow();
    expect(() => new PasswordHasher({ policy: { parallelism: 0 } })).toThrow();
  });
});

describe("randomness and ids", () => {
  it("generates prefixed ids", () => {
    expect(generateId("pay")).toMatch(/^pay_[0-9A-Za-z]{22}$/);
    expect(() => generateId("Pay")).toThrow();
  });

  it("base62 is roughly uniform", () => {
    const s = Array.from({ length: 250 }, () => randomBase62(248)).join(""); // 62,000 chars
    const counts = new Map<string, number>();
    for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    expect(counts.size).toBe(62);
    for (const c of counts.values()) {
      expect(c).toBeGreaterThan(800);
      expect(c).toBeLessThan(1200);
    }
  });

  it("tokens and codes have the right shape", () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateNumericCode(8)).toMatch(/^\d{8}$/);
    expect(new Set(Array.from({ length: 100 }, () => randomToken())).size).toBe(100);
  });
});

describe("safeEqual", () => {
  it("compares correctly, including different lengths", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual(Buffer.from("x"), "x")).toBe(true);
  });

  it("returns false (never throws) for missing values", () => {
    expect(safeEqual("abc", undefined)).toBe(false);
    expect(safeEqual(undefined, undefined)).toBe(false);
    expect(safeEqual(null, "")).toBe(false);
    expect(safeEqual(123, "123")).toBe(false);
  });
});

describe("verify functions with missing stored hashes", () => {
  it("return false instead of throwing", () => {
    const hasher = new ApiKeyHasher(randomBytes(32));
    const k = hasher.generate("sk", "live");
    expect(hasher.verify(k.key, undefined as unknown as string)).toBe(false);
    const t = createSecretToken();
    expect(verifySecretToken(t.token, undefined as unknown as string)).toBe(false);
    const otp = new OtpService(randomBytes(32));
    expect(otp.verify("payout_confirm", "po_1", "123456", undefined as unknown as string)).toBe(
      false,
    );
  });

  it("reject missing purposes and prefixes", () => {
    const otp = new OtpService(randomBytes(32));
    expect(() => otp.create(undefined as unknown as string, "po_1")).toThrow();
    expect(() => generateId(undefined as unknown as string)).toThrow();
  });
});

describe("masking", () => {
  it("masks values for display", () => {
    expect(maskTail("007780000123456789012345")).toBe("••••••••••••••••••••2345");
    expect(maskRib("007 780 000123456789012345")).toBe("RIB •••• 2345");
    expect(maskEmail("salma@example.com")).toBe("s••••@example.com");
    expect(maskPhone("+212612345678")).toBe("+212 •••• •• 78");
    expect(maskTail("ab")).toBe("•b");
  });
});
