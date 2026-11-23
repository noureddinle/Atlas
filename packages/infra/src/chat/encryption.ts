import type { ChatBody, ChatGrantScope, ChatResponse } from "@atlas/contract";
import {
  ChatBodySchema,
  ChatGrantScopeSchema,
  ChatResponseSchema,
  UuidSchema,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import { AppError } from "@atlas/shared";

export interface ChatRunBinding extends ChatGrantScope {
  chatRunId: string;
}

const BindingSchema = ChatGrantScopeSchema.extend({ chatRunId: UuidSchema });

function options(input: ChatRunBinding, field: "request" | "result") {
  const binding = BindingSchema.parse(input);
  return {
    context: "chat_run",
    aad: [
      "chat-run",
      binding.merchantId.toLowerCase(),
      binding.chatRunId.toLowerCase(),
      binding.userId.toLowerCase(),
      binding.sessionId.toLowerCase(),
      field,
    ].join(":"),
  };
}

export function createChatRunEncryption(encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">) {
  async function encrypt(input: ChatRunBinding, field: "request" | "result", value: unknown) {
    const plaintext = Buffer.from(JSON.stringify(value), "utf8");
    try {
      return await encryptor.encrypt(plaintext, options(input, field));
    } catch {
      throw new AppError("service_unavailable", "Chat data protection is unavailable.");
    } finally {
      plaintext.fill(0);
    }
  }

  async function decrypt<T>(
    input: ChatRunBinding,
    field: "request" | "result",
    ciphertext: string,
    schema: { parse(value: unknown): T },
  ): Promise<T> {
    let plaintext: Buffer | undefined;
    try {
      plaintext = await encryptor.decrypt(ciphertext, options(input, field));
      return schema.parse(JSON.parse(plaintext.toString("utf8")));
    } catch {
      throw new AppError("service_unavailable", "Chat data protection is unavailable.");
    } finally {
      plaintext?.fill(0);
    }
  }

  return {
    encryptRequest: (input: ChatRunBinding, value: ChatBody) =>
      encrypt(input, "request", ChatBodySchema.parse(value)),
    decryptRequest: (input: ChatRunBinding, value: string) =>
      decrypt(input, "request", value, ChatBodySchema),
    encryptResult: (input: ChatRunBinding, value: ChatResponse) =>
      encrypt(input, "result", ChatResponseSchema.parse(value)),
    decryptResult: (input: ChatRunBinding, value: string) =>
      decrypt(input, "result", value, ChatResponseSchema),
  };
}

export type ChatRunEncryption = ReturnType<typeof createChatRunEncryption>;
