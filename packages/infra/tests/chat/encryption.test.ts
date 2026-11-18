import { randomUUID } from "node:crypto";
import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createChatRunEncryption } from "../../src/chat/encryption.js";
import { createChatProgressEncryption } from "../../src/chat/progress/encrypt.js";

const field = new FieldEncryptor({
  keyProvider: new LocalKeyProvider({ keys: { test: Buffer.alloc(32, 7) }, currentKeyId: "test" }),
});
afterEach(() => field.clearCache());
const encryption = createChatRunEncryption(field);
const binding = {
  merchantId: randomUUID(),
  mode: "test" as const,
  chatRunId: randomUUID(),
  userId: randomUUID(),
  sessionId: randomUUID(),
};
const input = { message: "private synthetic prompt", locale: "ary" as const };

describe("chat run encryption", () => {
  it("decrypts pre-rename requests and preserves the model assistant role", async () => {
    const request = { ...input, history: [{ role: "assistant", content: "Earlier reply" }] };
    const ciphertext = await field.encrypt(JSON.stringify(request), {
      context: "assistant_job",
      aad: [
        "assistant-job",
        "v1",
        binding.merchantId,
        binding.mode,
        binding.chatRunId,
        binding.userId,
        binding.sessionId,
        "request",
      ].join(":"),
    });
    await expect(encryption.decryptRequest(binding, ciphertext)).resolves.toEqual(request);
  });

  it("normalizes encrypted pre-rename progress without changing its binding", async () => {
    const progress = createChatProgressEncryption(field);
    const target = { ...binding, attempt: 1, sequence: 4 };
    const previous = {
      type: "assistant.job.progress",
      data: { assistantJobId: binding.chatRunId, attempt: 1, sequence: 4, text: "Earlier text" },
    };
    const ciphertext = await field.encrypt(JSON.stringify(previous), {
      context: "assistant_job",
      aad: [
        "assistant-job",
        "v1",
        binding.merchantId,
        binding.mode,
        binding.chatRunId,
        binding.userId,
        binding.sessionId,
        "progress",
        "1",
        "4",
      ].join(":"),
    });
    await expect(progress.decrypt(target, ciphertext)).resolves.toEqual({
      type: "chat.run.progress",
      data: { chatRunId: binding.chatRunId, attempt: 1, sequence: 4, text: "Earlier text" },
    });
    await expect(progress.decrypt({ ...target, sequence: 5 }, ciphertext)).rejects.toHaveProperty(
      "code",
      "service_unavailable",
    );
    await expect(progress.encrypt(target, previous as never)).rejects.toHaveProperty(
      "code",
      "service_unavailable",
    );
  });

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
        binding.chatRunId,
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
  it.each(["merchantId", "chatRunId", "userId", "sessionId"] as const)(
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
