import type { EmailMessage, EncryptedEmailJob } from "@software/contract";
import { describe, expect, it, vi } from "vitest";
import { createEmailJobHandler } from "../../src/email/handler.js";
import type { EmailTransport } from "../../src/email/types.js";
import type { JobContext } from "../../src/queue/types.js";
import { PermanentJobError } from "../../src/shared/errors.js";
import { noopLogger } from "../../src/shared/logger.js";

const now = Date.parse("2030-01-01T00:00:00.000Z");
const message: EmailMessage = {
  from: "Software <auth@example.test>",
  to: "seller@example.test",
  subject: "Verify your synthetic account",
  text: "https://example.test/auth/verify-email#token=synthetic-token",
  expiresAt: new Date(now + 60_000).toISOString(),
};
const job: EncryptedEmailJob = {
  version: 1,
  id: "00000000-0000-4000-8000-000000000001",
  ciphertext: "synthetic-encrypted-envelope",
};
const context: JobContext = {
  id: job.id,
  attempt: 0,
  signal: new AbortController().signal,
  logger: noopLogger,
};

function fixture(plaintext = JSON.stringify(message)) {
  const buffers: Buffer[] = [];
  const decrypt = vi.fn(async () => {
    const buffer = Buffer.from(plaintext);
    buffers.push(buffer);
    return buffer;
  });
  const send = vi.fn<EmailTransport["send"]>(async () => "synthetic-provider-message");
  const handler = createEmailJobHandler({
    encryption: { encrypt: vi.fn(), decrypt },
    transport: { send },
    now: () => now,
  });

  return { handler, decrypt, send, buffers };
}

describe("encrypted email delivery", () => {
  it("keeps the encryption binding and provider idempotency key stable across retries", async () => {
    const { handler, decrypt, send, buffers } = fixture();

    await handler(job, context);
    await handler(job, { ...context, attempt: 1 });

    expect(decrypt).toHaveBeenCalledTimes(2);
    expect(decrypt).toHaveBeenCalledWith(job.ciphertext, {
      context: "email_message",
      aad: `email:v1:${job.id}`,
    });
    expect(send).toHaveBeenCalledTimes(2);
    for (const [delivered, options] of send.mock.calls) {
      expect(delivered).toEqual(message);
      expect(options).toEqual({
        idempotencyKey: `email/${job.id}`,
        signal: context.signal,
      });
    }
    expect(buffers.every((buffer) => buffer.every((byte) => byte === 0))).toBe(true);
  });

  it.each(["from", "to", "subject"] as const)(
    "rejects header injection through %s and wipes decrypted plaintext",
    async (field) => {
      const { handler, send, buffers } = fixture(
        JSON.stringify({ ...message, [field]: `${message[field]}\n` }),
      );

      await expect(handler(job, context)).rejects.toBeInstanceOf(PermanentJobError);

      expect(send).not.toHaveBeenCalled();
      expect(buffers[0]?.every((byte) => byte === 0)).toBe(true);
    },
  );

  it("rejects malformed decrypted JSON without sending it", async () => {
    const { handler, send, buffers } = fixture("{");

    await expect(handler(job, context)).rejects.toBeInstanceOf(PermanentJobError);

    expect(send).not.toHaveBeenCalled();
    expect(buffers[0]?.every((byte) => byte === 0)).toBe(true);
  });

  it("skips expired authentication links and wipes decrypted plaintext", async () => {
    const { handler, send, buffers } = fixture(
      JSON.stringify({ ...message, expiresAt: new Date(now).toISOString() }),
    );

    await handler(job, context);

    expect(send).not.toHaveBeenCalled();
    expect(buffers[0]?.every((byte) => byte === 0)).toBe(true);
  });

  it("preserves retryable transport failures and wipes decrypted plaintext", async () => {
    const { handler, send, buffers } = fixture();
    const unavailable = new Error("Synthetic transport unavailable");
    send.mockRejectedValueOnce(unavailable);

    await expect(handler(job, context)).rejects.toBe(unavailable);

    expect(buffers[0]?.every((byte) => byte === 0)).toBe(true);
  });
});
