import { describe, expect, it } from "vitest";
import {
  CryptoError,
  FieldEncryptor,
  type FieldEncryptorOptions,
  LocalKeyProvider,
  paymentProviderCredentialsContext,
} from "../src/index.js";
import { CountingProvider, KEY_A, KEY_B, localProvider, tamperSegment } from "./support/helpers.js";

const RIB = "007780000123456789012345";
const ROW = { context: "rib", aad: "bank_account:1" } as const;

/** Encryptor with aad optional, for tests about other behaviour. */
function fe(opts: Partial<FieldEncryptorOptions> = {}): FieldEncryptor {
  return new FieldEncryptor({ keyProvider: localProvider(), requireAad: false, ...opts });
}

describe("FieldEncryptor", () => {
  it("round-trips strings and bytes", async () => {
    const enc = fe();
    const c = await enc.encrypt(RIB, ROW);
    expect(await enc.decryptString(c, ROW)).toBe(RIB);

    const bytes = new Uint8Array([0, 1, 2, 255]);
    const c2 = await enc.encrypt(bytes, { context: paymentProviderCredentialsContext });
    expect([...(await enc.decrypt(c2, { context: paymentProviderCredentialsContext }))]).toEqual([
      0, 1, 2, 255,
    ]);
  });

  it("round-trips empty and unicode values", async () => {
    const enc = fe();
    for (const v of ["", "سلمى العمراني", "Café ☕"]) {
      const c = await enc.encrypt(v, { context: "name" });
      expect(await enc.decryptString(c, { context: "name" })).toBe(v);
    }
  });

  it("produces the documented v1 format without leaking plaintext", async () => {
    const enc = fe();
    const c = await enc.encrypt(RIB, ROW);
    const parts = c.split(".");
    expect(parts).toHaveLength(6);
    expect(parts[0]).toBe("v1");
    expect(c).not.toContain(RIB);
    expect(c).toMatch(/^[A-Za-z0-9_.-]+$/);
    expect(enc.inspect(c)).toEqual({ version: "v1", keyId: "a" });
  });

  it("uses a fresh IV each time (same input → different ciphertext)", async () => {
    const enc = fe();
    expect(await enc.encrypt(RIB, ROW)).not.toBe(await enc.encrypt(RIB, ROW));
  });

  it("fails on wrong context", async () => {
    const enc = fe();
    const c = await enc.encrypt(RIB, ROW);
    await expect(enc.decrypt(c, { ...ROW, context: "webhook_secret" })).rejects.toMatchObject({
      code: "DECRYPTION_FAILED",
    });
  });

  describe("record binding (aad)", () => {
    it("is required by default", async () => {
      const enc = new FieldEncryptor({ keyProvider: localProvider() });
      await expect(enc.encrypt(RIB, { context: "rib" })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      });
      await expect(enc.encrypt(RIB, { context: "rib", aad: "" })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      });
      const c = await enc.encrypt(RIB, ROW);
      expect(await enc.decryptString(c, ROW)).toBe(RIB);
    });

    it("fails on a different row", async () => {
      const enc = fe();
      const c = await enc.encrypt(RIB, ROW);
      await expect(enc.decrypt(c, { ...ROW, aad: "bank_account:2" })).rejects.toMatchObject({
        code: "DECRYPTION_FAILED",
      });
      await expect(enc.decrypt(c, { context: "rib" })).rejects.toMatchObject({
        code: "DECRYPTION_FAILED",
      });
    });

    it("treats 'no aad' and empty aad as different bindings", async () => {
      const enc = fe();
      const none = await enc.encrypt(RIB, { context: "rib" });
      await expect(enc.decrypt(none, { context: "rib", aad: "" })).rejects.toMatchObject({
        code: "DECRYPTION_FAILED",
      });
      const empty = await enc.encrypt(RIB, { context: "rib", aad: "" });
      await expect(enc.decrypt(empty, { context: "rib" })).rejects.toMatchObject({
        code: "DECRYPTION_FAILED",
      });
    });
  });

  it.each([
    [2, "wrapped key"],
    [3, "iv"],
    [4, "ciphertext"],
    [5, "tag"],
  ])("detects tampering in segment %i (%s)", async (index) => {
    const enc = fe({ dataKeyCache: false });
    const c = await enc.encrypt(RIB, ROW);
    await expect(enc.decrypt(tamperSegment(c, index), ROW)).rejects.toBeInstanceOf(CryptoError);
  });

  it("rejects non-canonical base64url (no malleable ciphertext strings)", async () => {
    const enc = fe();
    const c = await enc.encrypt(RIB, ROW);
    const parts = c.split(".");
    const tag = parts[5] as string; // 16 bytes → 22 chars, last char has 4 spare bits
    const last = tag.at(-1) as string;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const i = alphabet.indexOf(last);
    parts[5] = tag.slice(0, -1) + alphabet[(i & ~0b1111) | ((i + 1) & 0b1111)];
    await expect(enc.decrypt(parts.join("."), ROW)).rejects.toMatchObject({
      code: "INVALID_FORMAT",
    });
  });

  it("rejects a swapped key id", async () => {
    const enc = fe();
    const c = await enc.encrypt(RIB, ROW);
    const parts = c.split(".");
    parts[1] = Buffer.from("b").toString("base64url");
    await expect(enc.decrypt(parts.join("."), ROW)).rejects.toMatchObject({
      code: "DECRYPTION_FAILED",
    });
  });

  it("rejects malformed input and unknown versions", async () => {
    const enc = fe();
    await expect(enc.decrypt("hello", ROW)).rejects.toMatchObject({ code: "INVALID_FORMAT" });
    await expect(enc.decrypt("v2.a.b.c.d.e", ROW)).rejects.toMatchObject({
      code: "UNSUPPORTED_VERSION",
    });
    await expect(enc.decrypt("v1.YQ.!!.c.d.e", ROW)).rejects.toMatchObject({
      code: "INVALID_FORMAT",
    });
  });

  it("rejects unknown keys", async () => {
    const other = fe({
      keyProvider: new LocalKeyProvider({ keys: { z: KEY_A }, currentKeyId: "z" }),
    });
    const c = await other.encrypt(RIB, ROW);
    await expect(fe().decrypt(c, ROW)).rejects.toMatchObject({ code: "UNKNOWN_KEY" });
  });

  it("validates context (including missing values) and size", async () => {
    const enc = fe();
    await expect(enc.encrypt("x", { context: "Bad Context" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(enc.encrypt("x", { context: "a|b" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      enc.encrypt("x", { context: undefined as unknown as string }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(enc.encrypt("x", { context: null as unknown as string })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      enc.encrypt(Buffer.alloc(1024 * 1024 + 1), { context: "rib" }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
  });

  it("validates cache limits", () => {
    expect(() => fe({ dataKeyCache: { maxUses: Infinity } })).toThrow(CryptoError);
    expect(() => fe({ dataKeyCache: { ttlMs: Infinity } })).toThrow(CryptoError);
    expect(() => fe({ dataKeyCache: { maxUses: 2 ** 32 } })).toThrow(CryptoError);
    expect(() => fe({ dataKeyCache: { maxDecryptEntries: 0 } })).toThrow(CryptoError);
  });

  describe("key rotation", () => {
    it("decrypts old values, flags them, and re-encrypts under the new key", async () => {
      const oldCipher = await fe({ keyProvider: localProvider("a") }).encrypt(RIB, ROW);
      const newEnc = fe({ keyProvider: localProvider("b") });
      expect(newEnc.needsReEncryption(oldCipher)).toBe(true);
      expect(await newEnc.decryptString(oldCipher, ROW)).toBe(RIB);

      const rotated = await newEnc.reEncrypt(oldCipher, ROW);
      expect(newEnc.inspect(rotated).keyId).toBe("b");
      expect(newEnc.needsReEncryption(rotated)).toBe(false);
      expect(await newEnc.decryptString(rotated, ROW)).toBe(RIB);
    });
  });

  describe("data key cache", () => {
    it("reuses one wrapped DEK per context and caches unwraps", async () => {
      const counting = new CountingProvider(localProvider());
      const enc = fe({ keyProvider: counting });
      const cs = await Promise.all(Array.from({ length: 50 }, (_, i) => enc.encrypt(`v${i}`, ROW)));
      expect(counting.wraps).toBe(1);

      await enc.encrypt("x", { context: "webhook_secret" });
      expect(counting.wraps).toBe(2);

      for (const c of cs) await enc.decrypt(c, ROW);
      expect(counting.unwraps).toBe(1);
    });

    it("rotates the DEK after maxUses, also for concurrent callers", async () => {
      const counting = new CountingProvider(localProvider());
      const enc = fe({ keyProvider: counting, dataKeyCache: { maxUses: 3 } });
      for (let i = 0; i < 7; i++) await enc.encrypt("v", ROW);
      expect(counting.wraps).toBe(3);

      const counting2 = new CountingProvider(localProvider());
      const enc2 = fe({ keyProvider: counting2, dataKeyCache: { maxUses: 3 } });
      const cs = await Promise.all(Array.from({ length: 10 }, () => enc2.encrypt("v", ROW)));
      const wrappedKeys = new Map<string, number>();
      for (const c of cs) {
        const w = c.split(".")[2] as string;
        wrappedKeys.set(w, (wrappedKeys.get(w) ?? 0) + 1);
      }
      for (const n of wrappedKeys.values()) expect(n).toBeLessThanOrEqual(3);
    });

    it("can be disabled", async () => {
      const counting = new CountingProvider(localProvider());
      const enc = fe({ keyProvider: counting, dataKeyCache: false });
      const a = await enc.encrypt("v", ROW);
      await enc.encrypt("v", ROW);
      await enc.decrypt(a, ROW);
      await enc.decrypt(a, ROW);
      expect(counting.wraps).toBe(2);
      expect(counting.unwraps).toBe(2);
    });

    it("clearCache() during an in-flight encrypt never produces a bad ciphertext", async () => {
      const provider = localProvider();
      const enc = fe({ keyProvider: provider });
      await enc.encrypt("warm-up", ROW); // populate the cache
      const pending = Array.from({ length: 20 }, (_, i) => enc.encrypt(`SECRET-${i}`, ROW));
      enc.clearCache();
      const cs = await Promise.all(pending);
      const fresh = fe({ keyProvider: provider, dataKeyCache: false });
      for (const [i, c] of cs.entries())
        expect(await fresh.decryptString(c, ROW)).toBe(`SECRET-${i}`);
    });

    it("clearCache() during a first wrap does not repopulate the cache", async () => {
      const counting = new CountingProvider(localProvider());
      const enc = fe({ keyProvider: counting });
      const p = enc.encrypt("a", ROW);
      enc.clearCache();
      await p;
      await enc.encrypt("b", ROW);
      expect(counting.wraps).toBe(2);
    });

    it("LRU eviction under concurrency never breaks decryption", async () => {
      const provider = localProvider();
      const writer = fe({ keyProvider: provider, dataKeyCache: false });
      const cs = await Promise.all(
        Array.from({ length: 12 }, (_, i) => writer.encrypt(`v${i}`, ROW)),
      );
      const reader = fe({ keyProvider: provider, dataKeyCache: { maxDecryptEntries: 1 } });
      const out = await Promise.all(cs.map((c) => reader.decryptString(c, ROW)));
      expect(out).toEqual(cs.map((_, i) => `v${i}`));
    });
  });
});

describe("LocalKeyProvider", () => {
  it("loads from env", async () => {
    const p = LocalKeyProvider.fromEnv({
      CRYPTO_LOCAL_KEYS: `k1:${KEY_A}, k2:${KEY_B}`,
      CRYPTO_LOCAL_CURRENT_KEY_ID: "k2",
    });
    expect(p.currentKeyId()).toBe("k2");
  });

  it("rejects bad configuration", () => {
    expect(() => new LocalKeyProvider({ keys: { a: "c2hvcnQ=" }, currentKeyId: "a" })).toThrow(
      CryptoError,
    );
    expect(() => new LocalKeyProvider({ keys: { a: KEY_A }, currentKeyId: "missing" })).toThrow(
      CryptoError,
    );
    expect(() => LocalKeyProvider.fromEnv({})).toThrow(CryptoError);
  });

  it("is opt-in: refused unless dev/test, explicit env flag or option", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevFlag = process.env.CRYPTO_ALLOW_LOCAL_KEYS;
    try {
      for (const env of [undefined, "production", "staging"]) {
        if (env === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = env;
        delete process.env.CRYPTO_ALLOW_LOCAL_KEYS;
        expect(() => new LocalKeyProvider({ keys: { a: KEY_A }, currentKeyId: "a" })).toThrow(
          /development\/test/,
        );
      }
      expect(
        () =>
          new LocalKeyProvider({ keys: { a: KEY_A }, currentKeyId: "a", allowOutsideDev: true }),
      ).not.toThrow();
      process.env.CRYPTO_ALLOW_LOCAL_KEYS = "1";
      expect(() => new LocalKeyProvider({ keys: { a: KEY_A }, currentKeyId: "a" })).not.toThrow();
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevFlag === undefined) delete process.env.CRYPTO_ALLOW_LOCAL_KEYS;
      else process.env.CRYPTO_ALLOW_LOCAL_KEYS = prevFlag;
    }
  });

  it("generates valid keys", () => {
    expect(Buffer.from(LocalKeyProvider.generateKey(), "base64")).toHaveLength(32);
  });
});
