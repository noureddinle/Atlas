import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  DecryptCommand,
  EncryptCommand,
  IncorrectKeyException,
  InvalidCiphertextException,
  KMSClient,
  KMSInternalException,
  NotFoundException,
} from "@aws-sdk/client-kms";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AwsKmsKeyProvider,
  CryptoError,
  type CryptoErrorCode,
  createConfiguredKeyProvider,
  FieldEncryptor,
} from "../src/index.js";

const KEY_ARN = "arn:aws:kms:eu-west-3:123456789012:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const OTHER_ARN = "arn:aws:kms:eu-west-3:123456789012:key/11111111-2222-3333-4444-555555555555";
const ROW = { context: "rib", aad: "bank_account:1" } as const;

type Sent = EncryptCommand | DecryptCommand;
type Reply = (command: Sent) => object | Promise<object>;

/** A real client whose requests never leave the process. */
function kmsClient(reply: Reply) {
  const client = new KMSClient({ region: "eu-west-3" });
  const sent: Sent[] = [];
  const send = vi.spyOn(client, "send").mockImplementation(async (command) => {
    if (!(command instanceof EncryptCommand || command instanceof DecryptCommand)) {
      throw new Error("Unexpected KMS command");
    }
    sent.push(command);
    return reply(command);
  });
  const destroy = vi.spyOn(client, "destroy");
  return { client, sent, send, destroy };
}

/** KMS itself, in memory: AES-256-GCM bound to the key ARN and the encryption context. */
function fakeKms() {
  const key = randomBytes(32);
  const aad = (keyId: string | undefined, context: Record<string, string> | undefined) =>
    Buffer.from(JSON.stringify([keyId, context]));

  return kmsClient((command) => {
    if (command instanceof EncryptCommand) {
      const { KeyId, Plaintext, EncryptionContext } = command.input;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(aad(KeyId, EncryptionContext));
      const body = Buffer.concat([cipher.update(Plaintext ?? new Uint8Array()), cipher.final()]);
      return {
        $metadata: {},
        KeyId,
        CiphertextBlob: Buffer.concat([iv, body, cipher.getAuthTag()]),
      };
    }
    const { KeyId, CiphertextBlob, EncryptionContext } = command.input;
    const blob = Buffer.from(CiphertextBlob ?? new Uint8Array());
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, blob.subarray(0, 12))
        .setAAD(aad(KeyId, EncryptionContext))
        .setAuthTag(blob.subarray(-16));
      return {
        $metadata: {},
        KeyId,
        Plaintext: Buffer.concat([decipher.update(blob.subarray(12, -16)), decipher.final()]),
      };
    } catch {
      throw new InvalidCiphertextException({ message: "Invalid ciphertext", $metadata: {} });
    }
  });
}

async function failure(work: Promise<unknown>): Promise<CryptoError> {
  const error = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof CryptoError)) throw new Error("Expected a CryptoError");
  return error;
}

const expectCode = async (work: Promise<unknown>, code: CryptoErrorCode) =>
  expect((await failure(work)).code).toBe(code);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AwsKmsKeyProvider configuration", () => {
  it.each([
    ["an alias", "arn:aws:kms:eu-west-3:987654321098:alias/fields"],
    ["a bare key ID", "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"],
    [
      "another partition",
      "arn:aws-cn:kms:cn-north-1:987654321098:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
    ],
    [
      "another service",
      "arn:aws:sns:eu-west-3:987654321098:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
    ],
    ["a malformed key ID", "arn:aws:kms:eu-west-3:987654321098:key/fields"],
    ["an empty value", ""],
  ])("refuses %s without echoing it", (_case, keyArn) => {
    const create = () => new AwsKmsKeyProvider({ keyArn });

    expect(create).toThrow(CryptoError);
    expect(create).toThrow("Invalid AWS KMS key ARN");
    expect(create).not.toThrow("987654321098");
  });

  it("names the key it wraps with", () => {
    const provider = new AwsKmsKeyProvider({
      keyArn: KEY_ARN,
      client: kmsClient(() => ({})).client,
    });

    expect(provider.name).toBe("aws-kms");
    expect(provider.currentKeyId()).toBe(KEY_ARN);
  });

  it("creates a client in the key's region when none is injected, and releases it", async () => {
    const regions: string[] = [];
    vi.spyOn(KMSClient.prototype, "send").mockImplementation(async function (this: KMSClient) {
      regions.push(await this.config.region());
      return { $metadata: {}, KeyId: KEY_ARN, CiphertextBlob: randomBytes(184) };
    });
    const destroy = vi.spyOn(KMSClient.prototype, "destroy");
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN });

    await provider.wrapDataKey(randomBytes(32), "rib");
    provider.close();

    expect(regions).toEqual(["eu-west-3"]);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("leaves an injected client to its owner", () => {
    const kms = kmsClient(() => ({}));

    new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client }).close();

    expect(kms.destroy).not.toHaveBeenCalled();
  });

  it("is what the configuration selects for aws-kms, in production too", () => {
    const provider = createConfiguredKeyProvider({
      NODE_ENV: "production",
      CRYPTO_KEY_PROVIDER: "aws-kms",
      AWS_KMS_KEY_ARN: KEY_ARN,
    });

    expect(provider).toBeInstanceOf(AwsKmsKeyProvider);
    expect(provider.currentKeyId()).toBe(KEY_ARN);
    provider.close?.();
  });
});

describe("AwsKmsKeyProvider wrapping", () => {
  it("encrypts the data key under the key ARN with the field purpose as encryption context", async () => {
    const blob = randomBytes(184);
    const kms = kmsClient(() => ({ $metadata: {}, KeyId: KEY_ARN, CiphertextBlob: blob }));
    const dek = randomBytes(32);

    const wrapped = await new AwsKmsKeyProvider({
      keyArn: KEY_ARN,
      client: kms.client,
    }).wrapDataKey(dek, "webhook_secret");

    expect(wrapped).toEqual({ keyId: KEY_ARN, wrapped: blob });
    const [command] = kms.sent;
    expect(command).toBeInstanceOf(EncryptCommand);
    expect(command?.input).toEqual({
      KeyId: KEY_ARN,
      Plaintext: dek,
      EncryptionContext: { context: "webhook_secret" },
    });
  });

  it.each([0, 16, 31, 33, 64])("refuses a %i-byte data key without calling KMS", async (size) => {
    const kms = kmsClient(() => ({}));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(provider.wrapDataKey(randomBytes(size), "rib"), "INVALID_INPUT");
    expect(kms.send).not.toHaveBeenCalled();
  });

  it.each([
    ["an access denial", new Error("AccessDeniedException")],
    ["a throttle", new Error("ThrottlingException")],
    ["an internal failure", new KMSInternalException({ message: "internal", $metadata: {} })],
    ["a disabled or missing key", new NotFoundException({ message: "missing", $metadata: {} })],
  ])("reports %s as a provider error, keeping the cause", async (_case, cause) => {
    const kms = kmsClient(() => {
      throw cause;
    });
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    const error = await failure(provider.wrapDataKey(randomBytes(32), "rib"));

    expect(error.code).toBe("KEY_PROVIDER_ERROR");
    expect(error.cause).toBe(cause);
  });

  it.each([
    ["another key", { KeyId: OTHER_ARN, CiphertextBlob: randomBytes(184) }],
    ["no key", { CiphertextBlob: randomBytes(184) }],
    ["no ciphertext", { KeyId: KEY_ARN }],
    ["an empty ciphertext", { KeyId: KEY_ARN, CiphertextBlob: new Uint8Array() }],
    ["an oversized ciphertext", { KeyId: KEY_ARN, CiphertextBlob: randomBytes(6145) }],
  ])("refuses a response naming %s", async (_case, response) => {
    const kms = kmsClient(() => ({ $metadata: {}, ...response }));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(provider.wrapDataKey(randomBytes(32), "rib"), "KEY_PROVIDER_ERROR");
  });
});

describe("AwsKmsKeyProvider unwrapping", () => {
  it("decrypts under the key ARN and context, then zeroes KMS's copy of the data key", async () => {
    const dek = randomBytes(32);
    const plaintext = Buffer.from(dek);
    const blob = randomBytes(184);
    const kms = kmsClient(() => ({ $metadata: {}, KeyId: KEY_ARN, Plaintext: plaintext }));

    const unwrapped = await new AwsKmsKeyProvider({
      keyArn: KEY_ARN,
      client: kms.client,
    }).unwrapDataKey(KEY_ARN, blob, "rib");

    expect(unwrapped).toEqual(dek);
    expect(plaintext.every((byte) => byte === 0)).toBe(true);
    const [command] = kms.sent;
    expect(command).toBeInstanceOf(DecryptCommand);
    expect(command?.input).toEqual({
      KeyId: KEY_ARN,
      CiphertextBlob: blob,
      EncryptionContext: { context: "rib" },
    });
  });

  it("refuses a ciphertext that names another key, without calling KMS", async () => {
    const kms = kmsClient(() => ({}));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(provider.unwrapDataKey(OTHER_ARN, randomBytes(184), "rib"), "UNKNOWN_KEY");
    expect(kms.send).not.toHaveBeenCalled();
  });

  it.each([0, 6145])("refuses a %i-byte wrapped key without calling KMS", async (size) => {
    const kms = kmsClient(() => ({}));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(provider.unwrapDataKey(KEY_ARN, randomBytes(size), "rib"), "INVALID_FORMAT");
    expect(kms.send).not.toHaveBeenCalled();
  });

  it.each([
    ["a tampered ciphertext", new InvalidCiphertextException({ message: "bad", $metadata: {} })],
    ["another key's ciphertext", new IncorrectKeyException({ message: "bad", $metadata: {} })],
  ])("reports %s as a decryption failure", async (_case, cause) => {
    const kms = kmsClient(() => {
      throw cause;
    });
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    const error = await failure(provider.unwrapDataKey(KEY_ARN, randomBytes(184), "rib"));

    expect(error.code).toBe("DECRYPTION_FAILED");
    expect(error.cause).toBe(cause);
  });

  it.each([
    ["an access denial", new Error("AccessDeniedException")],
    ["an outage", new KMSInternalException({ message: "internal", $metadata: {} })],
    ["a timeout", Object.assign(new Error("socket timed out"), { name: "TimeoutError" })],
  ])("reports %s as a provider error, never as corrupt data", async (_case, cause) => {
    const kms = kmsClient(() => {
      throw cause;
    });
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(
      provider.unwrapDataKey(KEY_ARN, randomBytes(184), "rib"),
      "KEY_PROVIDER_ERROR",
    );
  });

  it.each([
    ["another key", OTHER_ARN, 32],
    ["no key", undefined, 32],
    ["a short data key", KEY_ARN, 16],
    ["a long data key", KEY_ARN, 48],
  ])("refuses a response with %s, and still zeroes it", async (_case, keyId, size) => {
    const plaintext = randomBytes(size);
    const kms = kmsClient(() => ({ $metadata: {}, KeyId: keyId, Plaintext: plaintext }));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(
      provider.unwrapDataKey(KEY_ARN, randomBytes(184), "rib"),
      "KEY_PROVIDER_ERROR",
    );
    expect(plaintext.every((byte) => byte === 0)).toBe(true);
  });

  it("refuses a response without a data key", async () => {
    const kms = kmsClient(() => ({ $metadata: {}, KeyId: KEY_ARN }));
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });

    await expectCode(
      provider.unwrapDataKey(KEY_ARN, randomBytes(184), "rib"),
      "KEY_PROVIDER_ERROR",
    );
  });
});

describe("field encryption through AWS KMS", () => {
  it("wipes the generated data key when KMS cannot wrap it", async () => {
    const kms = kmsClient(() => {
      throw new Error("unavailable");
    });
    const fields = new FieldEncryptor({
      keyProvider: new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client }),
    });

    await expectCode(fields.encrypt("test", ROW), "KEY_PROVIDER_ERROR");
    const command = kms.sent[0];
    if (!(command instanceof EncryptCommand)) throw new Error("Expected a wrap request");
    expect(command.input.Plaintext).toEqual(Buffer.alloc(32));
  });

  it("wipes retired and cleared cached keys without losing encrypted values", async () => {
    const kms = fakeKms();
    const fields = new FieldEncryptor({
      keyProvider: new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client }),
      dataKeyCache: { maxUses: 1 },
    });
    const first = await fields.encrypt("first", ROW);
    const second = await fields.encrypt("second", ROW);
    const [retired, current] = kms.sent;
    if (!(retired instanceof EncryptCommand && current instanceof EncryptCommand)) {
      throw new Error("Expected two wrap requests");
    }
    expect(retired.input.Plaintext).toEqual(Buffer.alloc(32));
    fields.clearCache();
    expect(current.input.Plaintext).toEqual(Buffer.alloc(32));
    await expect(fields.decryptString(first, ROW)).resolves.toBe("first");
    await expect(fields.decryptString(second, ROW)).resolves.toBe("second");
  });

  it("round-trips a value and stores the key ARN in the ciphertext", async () => {
    const kms = fakeKms();
    const fields = new FieldEncryptor({
      keyProvider: new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client }),
    });

    const ciphertext = await fields.encrypt("MA64 0000 0000 0000 0000 0000 0000", ROW);

    expect(Buffer.from(ciphertext.split(".")[1] ?? "", "base64url").toString()).toBe(KEY_ARN);
    expect(ciphertext).not.toContain("MA64");
    fields.clearCache();
    await expect(fields.decryptString(ciphertext, ROW)).resolves.toBe(
      "MA64 0000 0000 0000 0000 0000 0000",
    );
    expect(kms.sent.map((command) => command.constructor.name)).toEqual([
      "EncryptCommand",
      "DecryptCommand",
    ]);
  });

  it("cannot unwrap a data key under another field purpose", async () => {
    const kms = fakeKms();
    const provider = new AwsKmsKeyProvider({ keyArn: KEY_ARN, client: kms.client });
    const { keyId, wrapped } = await provider.wrapDataKey(randomBytes(32), "rib");

    await expectCode(provider.unwrapDataKey(keyId, wrapped, "webhook_secret"), "DECRYPTION_FAILED");
  });
});
