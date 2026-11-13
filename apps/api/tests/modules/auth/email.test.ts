import { EmailMessageSchema, EncryptedEmailJobSchema } from "@software/contract";
import { FieldEncryptor, LocalKeyProvider } from "@software/crypto";
import type { DatabaseTransaction } from "@software/db";
import { emailEncryptionOptions, emailJob, type JobQueue } from "@software/infra";
import { describe, expect, it, vi } from "vitest";
import { createApiEmailPublisher } from "../../../src/clients/index.js";
import { createAuthEmailScheduler } from "../../../src/modules/auth/index.js";

const config = {
  NODE_ENV: "test" as const,
  WEB_ORIGIN: "https://web.example.invalid",
  EMAIL_FROM: "Software <noreply@example.invalid>",
};
const transaction = {} as DatabaseTransaction;
const message = {
  email: "recipient@example.invalid",
  token: "synthetic-token-with+/special?characters",
  expiresAt: new Date("2030-01-01T00:00:00.000Z"),
};

function setup() {
  const encryption = new FieldEncryptor({
    keyProvider: new LocalKeyProvider({
      keys: { local_v1: Buffer.alloc(32, 1) },
      currentKeyId: "local_v1",
      allowOutsideDev: true,
    }),
  });
  const queue = {
    start: vi.fn<JobQueue["start"]>(),
    stop: vi.fn<JobQueue["stop"]>(),
    send: vi.fn<JobQueue["send"]>().mockResolvedValue("synthetic-queued-job"),
  };
  const publisher = createApiEmailPublisher({ queue, encryption });
  return {
    encryption,
    queue,
    publisher,
    scheduler: createAuthEmailScheduler({ config, publisher }),
  };
}

describe("auth email composition", () => {
  it.each([
    ["email_verification", "/auth/verify-email"],
    ["password_reset", "/auth/reset-password"],
  ] as const)("queues encrypted %s links in the caller's transaction", async (purpose, path) => {
    const { scheduler, publisher, encryption, queue } = setup();
    try {
      await scheduler.prepare();
      await scheduler.enqueue(transaction, { ...message, purpose });

      const call = queue.send.mock.calls[0];
      expect(call?.[0]).toBe(emailJob);
      const payload = EncryptedEmailJobSchema.parse(call?.[1]);
      expect(call?.[2]?.transaction).toBe(transaction);
      expect(call?.[2]?.id).toBe(payload.id);
      expect(JSON.stringify(payload)).not.toContain(message.token);
      const plaintext = await encryption.decrypt(
        payload.ciphertext,
        emailEncryptionOptions(payload.id),
      );
      try {
        const email = EmailMessageSchema.parse(JSON.parse(plaintext.toString("utf8")));
        expect(email).toMatchObject({
          from: config.EMAIL_FROM,
          to: message.email,
          expiresAt: message.expiresAt.toISOString(),
        });
        const link = new URL(email.text.split("\n\n")[1] ?? "");
        expect(link.origin).toBe(config.WEB_ORIGIN);
        expect(link.pathname).toBe(path);
        expect(link.search).toBe("");
        expect(new URLSearchParams(link.hash.slice(1)).get("token")).toBe(message.token);
      } finally {
        plaintext.fill(0);
      }
    } finally {
      await publisher.close();
      encryption.clearCache();
    }
    expect(queue.start).not.toHaveBeenCalled();
    expect(queue.stop).not.toHaveBeenCalled();
  });

  it("propagates enqueue failure so the auth transaction can roll back", async () => {
    const { scheduler, publisher, encryption, queue } = setup();
    queue.send.mockResolvedValue(null);
    try {
      await scheduler.prepare();
      await expect(
        scheduler.enqueue(transaction, { ...message, purpose: "email_verification" }),
      ).rejects.toThrow("Email job was not scheduled");
    } finally {
      await publisher.close();
      encryption.clearCache();
    }
  });

  it.each([
    { ...config, EMAIL_FROM: undefined },
    { ...config, NODE_ENV: "production" as const, WEB_ORIGIN: "http://web.example.invalid" },
  ])("rejects unsafe auth email configuration before preparing the publisher", async (config) => {
    const publisher = { prepare: vi.fn(), enqueue: vi.fn() };
    const scheduler = createAuthEmailScheduler({ config, publisher });
    await expect(scheduler.prepare()).rejects.toThrow();
    expect(publisher.prepare).not.toHaveBeenCalled();
    expect(publisher.enqueue).not.toHaveBeenCalled();
  });
});
