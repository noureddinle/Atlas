import type { ChatBody, ChatGrantScope, ChatResponse } from "@software/contract";
import {
  ChatBodySchema,
  ChatGrantScopeSchema,
  ChatResponseSchema,
  UuidSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import { AppError } from "@software/shared";

export interface ChatRunBinding extends ChatGrantScope {
  chatRunId: string;
}

// Historical encrypted results retain their original bytes. Normalize the
// previous payout field only when reading, then validate the complete result.
function parseStoredResult(value: unknown): ChatResponse {
  if (value === null || typeof value !== "object" || !("actions" in value)) {
    return ChatResponseSchema.parse(value);
  }
  const actions = value.actions;
  if (!Array.isArray(actions)) return ChatResponseSchema.parse(value);
  return ChatResponseSchema.parse({
    ...value,
    actions: actions.map((action: unknown) => {
      if (
        action === null ||
        typeof action !== "object" ||
        !("type" in action) ||
        action.type !== "payout_proposal" ||
        !("bankAccountId" in action) ||
        "accountId" in action
      ) {
        return action;
      }
      const { bankAccountId, ...fields } = action;
      return { ...fields, accountId: bankAccountId };
    }),
  });
}

function options(input: ChatRunBinding, field: "request" | "result") {
  const binding = ChatGrantScopeSchema.extend({ chatRunId: UuidSchema }).parse(input);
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
      decrypt(input, "result", value, { parse: parseStoredResult }),
  };
}

export type ChatRunEncryption = ReturnType<typeof createChatRunEncryption>;
