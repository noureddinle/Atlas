import type {
  AssistantChatBody,
  AssistantChatResponse,
  AssistantGrantScope,
} from "@software/contract";
import {
  AssistantChatBodySchema,
  AssistantChatResponseSchema,
  AssistantGrantScopeSchema,
  UuidSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import { AppError } from "@software/shared";

export interface AssistantJobBinding extends AssistantGrantScope {
  assistantJobId: string;
}

function options(input: AssistantJobBinding, field: "request" | "result") {
  const binding = AssistantGrantScopeSchema.extend({ assistantJobId: UuidSchema }).parse(input);
  return {
    context: "assistant_job",
    aad: [
      "assistant-job",
      "v1",
      binding.merchantId.toLowerCase(),
      binding.mode,
      binding.assistantJobId.toLowerCase(),
      binding.userId.toLowerCase(),
      binding.sessionId.toLowerCase(),
      field,
    ].join(":"),
  };
}

export function createAssistantJobEncryption(
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">,
) {
  async function encrypt(input: AssistantJobBinding, field: "request" | "result", value: unknown) {
    const plaintext = Buffer.from(JSON.stringify(value), "utf8");
    try {
      return await encryptor.encrypt(plaintext, options(input, field));
    } catch {
      throw new AppError("service_unavailable", "Assistant data protection is unavailable.");
    } finally {
      plaintext.fill(0);
    }
  }

  async function decrypt<T>(
    input: AssistantJobBinding,
    field: "request" | "result",
    ciphertext: string,
    schema: { parse(value: unknown): T },
  ): Promise<T> {
    let plaintext: Buffer | undefined;
    try {
      plaintext = await encryptor.decrypt(ciphertext, options(input, field));
      return schema.parse(JSON.parse(plaintext.toString("utf8")));
    } catch {
      throw new AppError("service_unavailable", "Assistant data protection is unavailable.");
    } finally {
      plaintext?.fill(0);
    }
  }

  return {
    encryptRequest: (input: AssistantJobBinding, value: AssistantChatBody) =>
      encrypt(input, "request", AssistantChatBodySchema.parse(value)),
    decryptRequest: (input: AssistantJobBinding, value: string) =>
      decrypt(input, "request", value, AssistantChatBodySchema),
    encryptResult: (input: AssistantJobBinding, value: AssistantChatResponse) =>
      encrypt(input, "result", AssistantChatResponseSchema.parse(value)),
    decryptResult: (input: AssistantJobBinding, value: string) =>
      decrypt(input, "result", value, AssistantChatResponseSchema),
  };
}

export type AssistantJobEncryption = ReturnType<typeof createAssistantJobEncryption>;
