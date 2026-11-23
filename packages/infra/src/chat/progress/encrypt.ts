import {
  ChatGrantScopeSchema,
  type ChatRunProgressEvent,
  ChatRunProgressEventSchema,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import { AppError } from "@atlas/shared";
import type { z } from "zod";

const ProgressBindingSchema = ChatGrantScopeSchema.extend(
  ChatRunProgressEventSchema.shape.data.pick({
    chatRunId: true,
    attempt: true,
    sequence: true,
  }).shape,
);

export type ChatProgressBinding = z.infer<typeof ProgressBindingSchema>;

function options(binding: ChatProgressBinding) {
  return {
    context: "chat_run",
    aad: [
      "chat-run",
      binding.merchantId.toLowerCase(),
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

      return parseProgress(binding, JSON.parse(plaintext.toString("utf8")));
    } catch {
      throw new AppError("service_unavailable", "Chat data protection is unavailable.");
    } finally {
      plaintext?.fill(0);
    }
  }

  return { encrypt, decrypt };
}

export type ChatProgressEncryption = ReturnType<typeof createChatProgressEncryption>;
