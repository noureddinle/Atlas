import { randomUUID } from "node:crypto";
import { FieldEncryptor, LocalKeyProvider } from "@atlas/crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createChatRunEncryption } from "../../src/chat/encryption.js";

const field = new FieldEncryptor({
  keyProvider: new LocalKeyProvider({ keys: { test: Buffer.alloc(32, 7) }, currentKeyId: "test" }),
});
afterEach(() => field.clearCache());
const encryption = createChatRunEncryption(field);
const binding = {
  merchantId: randomUUID(),
  chatRunId: randomUUID(),
  userId: randomUUID(),
  sessionId: randomUUID(),
};
const input = { message: "private synthetic prompt", locale: "ary" as const };

describe("chat run encryption", () => {
  it("round-trips requests and results without plaintext storage", async () => {
    const cipher = await encryption.encryptRequest(binding, input);
    expect(cipher).not.toContain(input.message);
    await expect(encryption.decryptRequest(binding, cipher)).resolves.toEqual(input);
    const result = { reply: "private reply", citations: [], actions: [] };
    const answer = await encryption.encryptResult(binding, result);
    expect(answer).not.toContain(result.reply);
    await expect(encryption.decryptResult(binding, answer)).resolves.toEqual(result);
  });
  it.each(["merchantId", "chatRunId", "userId", "sessionId"] as const)(
    "binds ciphertext to %s",
    async (key) => {
      const cipher = await encryption.encryptRequest(binding, input);
      await expect(
        encryption.decryptRequest({ ...binding, [key]: randomUUID() }, cipher),
      ).rejects.toHaveProperty("code", "service_unavailable");
    },
  );
  it("binds ciphertext to its field", async () => {
    const cipher = await encryption.encryptRequest(binding, input);
    await expect(encryption.decryptResult(binding, cipher)).rejects.toHaveProperty(
      "code",
      "service_unavailable",
    );
  });
});
