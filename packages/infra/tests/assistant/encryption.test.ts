import { randomUUID } from "node:crypto";
import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createAssistantJobEncryption } from "../../src/assistant/encryption.js";

const field = new FieldEncryptor({
  keyProvider: new LocalKeyProvider({ keys: { test: Buffer.alloc(32, 7) }, currentKeyId: "test" }),
});
afterEach(() => field.clearCache());
const encryption = createAssistantJobEncryption(field);
const binding = {
  merchantId: randomUUID(),
  mode: "test" as const,
  assistantJobId: randomUUID(),
  userId: randomUUID(),
  sessionId: randomUUID(),
};
const input = { message: "private synthetic prompt", locale: "ary" as const };

describe("assistant job encryption", () => {
  it("round-trips requests and results without plaintext storage", async () => {
    const cipher = await encryption.encryptRequest(binding, input);
    expect(cipher).not.toContain(input.message);
    await expect(encryption.decryptRequest(binding, cipher)).resolves.toEqual(input);
    const result = { reply: "private reply", citations: [], actions: [] };
    const answer = await encryption.encryptResult(binding, result);
    expect(answer).not.toContain(result.reply);
    await expect(encryption.decryptResult(binding, answer)).resolves.toEqual(result);
  });
  it("reads historical payout proposals using the current account name", async () => {
    const accountId = randomUUID();
    const walletId = randomUUID();
    const previous = {
      reply: "Review this payout",
      citations: [],
      actions: [
        {
          type: "payout_proposal",
          requiresConfirmation: true,
          walletId,
          bankAccountId: accountId,
          amountMinor: "100",
        },
      ],
    };
    const ciphertext = await field.encrypt(JSON.stringify(previous), {
      context: "assistant_job",
      aad: [
        "assistant-job",
        "v1",
        binding.merchantId,
        binding.mode,
        binding.assistantJobId,
        binding.userId,
        binding.sessionId,
        "result",
      ].join(":"),
    });
    await expect(encryption.decryptResult(binding, ciphertext)).resolves.toEqual({
      ...previous,
      actions: [
        {
          type: "payout_proposal",
          requiresConfirmation: true,
          walletId,
          accountId,
          amountMinor: "100",
        },
      ],
    });
  });
  it.each(["merchantId", "assistantJobId", "userId", "sessionId"] as const)(
    "binds ciphertext to %s",
    async (key) => {
      const cipher = await encryption.encryptRequest(binding, input);
      await expect(
        encryption.decryptRequest({ ...binding, [key]: randomUUID() }, cipher),
      ).rejects.toHaveProperty("code", "service_unavailable");
    },
  );
  it("binds ciphertext to mode and field", async () => {
    const cipher = await encryption.encryptRequest(binding, input);
    await expect(
      encryption.decryptRequest({ ...binding, mode: "live" }, cipher),
    ).rejects.toHaveProperty("code", "service_unavailable");
    await expect(encryption.decryptResult(binding, cipher)).rejects.toHaveProperty(
      "code",
      "service_unavailable",
    );
  });
});
