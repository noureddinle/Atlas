import {
  ChatGrantScopeSchema,
  type ChatRunProgressEvent,
  ChatRunProgressEventSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import { AppError } from "@software/shared";
import { z } from "zod";

const ProgressBindingSchema = ChatGrantScopeSchema.extend(
  ChatRunProgressEventSchema.shape.data.pick({
    chatRunId: true,
    attempt: true,
    sequence: true,
  }).shape,
);

export type ChatProgressBinding = z.infer<typeof ProgressBindingSchema>;

// Only persisted progress can use the pre-rename envelope. New writes and public
// contracts remain strict chat-run envelopes.
const StoredProgressSchema = z.union([
  ChatRunProgressEventSchema,
  ChatRunProgressEventSchema.extend({
    type: z.literal("assistant.job.progress"),
    data: ChatRunProgressEventSchema.shape.data.omit({ chatRunId: true }).extend({
      assistantJobId: ChatRunProgressEventSchema.shape.data.shape.chatRunId,
    }),
  }).transform(
    ({ data: { assistantJobId, ...data } }): ChatRunProgressEvent => ({
      type: "chat.run.progress",
      data: { ...data, chatRunId: assistantJobId },
    }),
  ),
]);

function options(binding: ChatProgressBinding) {
  return {
    // Persisted v1 crypto domain: renaming these bytes would orphan existing ciphertext.
    context: "assistant_job",
    aad: [
      "assistant-job",
      "v1",
      binding.merchantId.toLowerCase(),
      binding.mode,
      binding.chatRunId.toLowerCase(),
      binding.userId.toLowerCase(),
      binding.sessionId.toLowerCase(),
      "progress",
      String(binding.attempt),
      String(binding.sequence),
    ].join(":"),
  };
}

function parseProgress(binding: ChatProgressBinding, value: unknown): ChatRunProgressEvent {
  const event = ChatRunProgressEventSchema.parse(value);

  if (
    event.data.chatRunId.toLowerCase() !== binding.chatRunId.toLowerCase() ||
    event.data.attempt !== binding.attempt ||
    event.data.sequence !== binding.sequence
  ) {
    throw new Error("Chat progress binding mismatch.");
  }

  return event;
}

export function createChatProgressEncryption(
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">,
) {
  async function encrypt(input: ChatProgressBinding, value: ChatRunProgressEvent): Promise<string> {
    let plaintext: Buffer | undefined;

    try {
      const binding = ProgressBindingSchema.parse(input);
      const event = parseProgress(binding, value);

      plaintext = Buffer.from(JSON.stringify(event), "utf8");

      return await encryptor.encrypt(plaintext, options(binding));
    } catch {
      throw new AppError("service_unavailable", "Chat data protection is unavailable.");
    } finally {
      plaintext?.fill(0);
    }
  }

  async function decrypt(
    input: ChatProgressBinding,
    ciphertext: string,
  ): Promise<ChatRunProgressEvent> {
    let plaintext: Buffer | undefined;

    try {
      const binding = ProgressBindingSchema.parse(input);

      plaintext = await encryptor.decrypt(ciphertext, options(binding));

      return parseProgress(
        binding,
        StoredProgressSchema.parse(JSON.parse(plaintext.toString("utf8"))),
      );
    } catch {
      throw new AppError("service_unavailable", "Chat data protection is unavailable.");
    } finally {
      plaintext?.fill(0);
    }
  }

  return { encrypt, decrypt };
}

export type ChatProgressEncryption = ReturnType<typeof createChatProgressEncryption>;
