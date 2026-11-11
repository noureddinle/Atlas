import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crc32c } from "../src/crc32c.js";
import { FieldEncryptor } from "../src/index.js";
import { GcpKmsKeyProvider, type KmsClientLike } from "../src/keys/gcp-kms.js";

const KEY_NAME = "projects/demo/locations/europe-southwest1/keyRings/payments/cryptoKeys/fields";
const ROW = { context: "rib", aad: "bank_account:1" } as const;

/** In-memory stand-in for Cloud KMS: AES-GCM with AAD and CRC32C checks, like the real service. */
class FakeKms implements KmsClientLike {
  readonly key = randomBytes(32);
  encrypts = 0;
  decrypts = 0;
  lastAad: string | undefined;
  corruptResponses = false;
  failDecryptWith: { code: number } | undefined;

  async encrypt(req: Parameters<KmsClientLike["encrypt"]>[0]) {
    this.encrypts++;
    const aad = req.additionalAuthenticatedData ?? Buffer.alloc(0);
    this.lastAad = aad.toString();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv);
    c.setAAD(Buffer.concat([Buffer.from(req.name), aad]));
    const ciphertext = Buffer.concat([iv, c.update(req.plaintext), c.final(), c.getAuthTag()]);
    return [
      {
        ciphertext,
        ciphertextCrc32c: {
          value: String((crc32c(ciphertext) ^ (this.corruptResponses ? 1 : 0)) >>> 0),
        },
        verifiedPlaintextCrc32c: req.plaintextCrc32c?.value === crc32c(req.plaintext),
        verifiedAdditionalAuthenticatedDataCrc32c:
          req.additionalAuthenticatedDataCrc32c?.value === crc32c(aad),
      },
    ] as const;
  }

  async decrypt(req: Parameters<KmsClientLike["decrypt"]>[0]) {
    this.decrypts++;
    if (this.failDecryptWith) throw Object.assign(new Error("kms error"), this.failDecryptWith);
    if (req.ciphertextCrc32c?.value !== crc32c(req.ciphertext)) {
      throw Object.assign(new Error("checksum mismatch"), { code: 3 });
    }
    const aad = req.additionalAuthenticatedData ?? Buffer.alloc(0);
    const iv = req.ciphertext.subarray(0, 12);
    const tag = req.ciphertext.subarray(req.ciphertext.length - 16);
    const ct = req.ciphertext.subarray(12, req.ciphertext.length - 16);
    try {
      const d = createDecipheriv("aes-256-gcm", this.key, iv);
      d.setAAD(Buffer.concat([Buffer.from(req.name), aad]));
      d.setAuthTag(tag);
      const plaintext = Buffer.concat([d.update(ct), d.final()]);
      return [
        {
          plaintext,
          plaintextCrc32c: { value: (crc32c(plaintext) ^ (this.corruptResponses ? 1 : 0)) >>> 0 },
        },
      ] as const;
    } catch {
      throw Object.assign(new Error("Decryption failed"), { code: 3 }); // INVALID_ARGUMENT
    }
  }
}

function encryptorWith(kms: KmsClientLike, opts: { cache?: false } = {}): FieldEncryptor {
  return new FieldEncryptor({
    keyProvider: new GcpKmsKeyProvider({ keyName: KEY_NAME, client: kms }),
    ...(opts.cache === false ? { dataKeyCache: false as const } : {}),
  });
}

describe("crc32c", () => {
  it("matches the standard check value", () => {
    expect(crc32c(Buffer.from("123456789"))).toBe(0xe3069283);
  });
});

describe("GcpKmsKeyProvider", () => {
  it("wraps DEKs through KMS with the context as AAD", async () => {
    const kms = new FakeKms();
    const enc = encryptorWith(kms);
    const c = await enc.encrypt("007780000123456789012345", ROW);
    expect(kms.lastAad).toBe("rib");
    expect(enc.inspect(c).keyId).toBe(KEY_NAME);
    expect(await enc.decryptString(c, ROW)).toBe("007780000123456789012345");
    expect(kms.encrypts).toBe(1);
    expect(kms.decrypts).toBe(1);
  });

  it("refuses ciphertexts that point at a non-allowed KMS key", async () => {
    const kms = new FakeKms();
    const enc = encryptorWith(kms);
    const parts = (await enc.encrypt("secret", ROW)).split(".");
    parts[1] = Buffer.from(KEY_NAME.replace("fields", "other")).toString("base64url");
    await expect(enc.decrypt(parts.join("."), ROW)).rejects.toMatchObject({ code: "UNKNOWN_KEY" });
    expect(kms.decrypts).toBe(0);
  });

  it("reports KMS outages / permission errors as KEY_PROVIDER_ERROR, not as corrupt data", async () => {
    const kms = new FakeKms();
    const c = await encryptorWith(kms).encrypt("secret", ROW);
    for (const code of [
      7 /* PERMISSION_DENIED */, 14 /* UNAVAILABLE */, 4 /* DEADLINE_EXCEEDED */,
      8 /* RESOURCE_EXHAUSTED */,
    ]) {
      kms.failDecryptWith = { code };
      await expect(encryptorWith(kms).decrypt(c, ROW)).rejects.toMatchObject({
        code: "KEY_PROVIDER_ERROR",
      });
    }
  });

  it("reports a rejected wrapped key (INVALID_ARGUMENT) as DECRYPTION_FAILED", async () => {
    const kms = new FakeKms();
    const c = await encryptorWith(kms).encrypt("secret", ROW);
    await expect(encryptorWith(kms).decrypt(c, { ...ROW, context: "other" })).rejects.toMatchObject(
      {
        code: "DECRYPTION_FAILED",
      },
    );
  });

  it("detects responses corrupted in transit (CRC32C)", async () => {
    const kms = new FakeKms();
    const good = await encryptorWith(kms, { cache: false }).encrypt("secret", ROW);
    kms.corruptResponses = true;
    await expect(encryptorWith(kms, { cache: false }).encrypt("secret", ROW)).rejects.toMatchObject(
      {
        code: "KEY_PROVIDER_ERROR",
      },
    );
    await expect(encryptorWith(kms, { cache: false }).decrypt(good, ROW)).rejects.toMatchObject({
      code: "KEY_PROVIDER_ERROR",
    });
  });

  it("refuses responses where KMS did not verify our checksums", async () => {
    const lazy: KmsClientLike = {
      encrypt: async () =>
        [
          {
            ciphertext: Buffer.alloc(40, 1),
            ciphertextCrc32c: { value: crc32c(Buffer.alloc(40, 1)) },
          },
        ] as const,
      decrypt: async () => [{}] as const,
    };
    await expect(encryptorWith(lazy).encrypt("x", ROW)).rejects.toMatchObject({
      code: "KEY_PROVIDER_ERROR",
    });
  });

  it("maps KMS encrypt failures to KEY_PROVIDER_ERROR", async () => {
    const failing: KmsClientLike = {
      encrypt: async () => {
        throw new Error("PERMISSION_DENIED");
      },
      decrypt: async () => {
        throw new Error("PERMISSION_DENIED");
      },
    };
    await expect(encryptorWith(failing).encrypt("x", ROW)).rejects.toMatchObject({
      code: "KEY_PROVIDER_ERROR",
    });
  });

  it("validates key names", () => {
    expect(() => new GcpKmsKeyProvider({ keyName: "not-a-key" })).toThrow(/invalid KMS/);
  });
});
