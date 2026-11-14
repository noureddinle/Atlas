import {
  AssistantGrantScopeSchema,
  type AssistantJobProgressEvent,
  AssistantJobProgressEventSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import { AppError } from "@software/shared";
import type { z } from "zod";

const ProgressBindingSchema = AssistantGrantScopeSchema.extend(
  AssistantJobProgressEventSchema.shape.data.pick({
    assistantJobId: true,
    attempt: true,
    sequence: true,
  }).shape,
);

export type AssistantProgressBinding = z.infer<typeof ProgressBindingSchema>;

function options(binding: AssistantProgressBinding) {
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
      "progress",
      String(binding.attempt),
      String(binding.sequence),
    ].join(":"),
  };
}

function parseProgress(
  binding: AssistantProgressBinding,
  value: unknown,
): AssistantJobProgressEvent {
  const event = AssistantJobProgressEventSchema.parse(value);

  if (
    event.data.assistantJobId.toLowerCase() !== binding.assistantJobId.toLowerCase() ||
    event.data.attempt !== binding.attempt ||
    event.data.sequence !== binding.sequence
  ) {
    throw new Error("Assistant progress binding mismatch.");
  }

  return event;
}

export function createAssistantProgressEncryption(
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">,
) {
  async function encrypt(
    input: AssistantProgressBinding,
    value: AssistantJobProgressEvent,
  ): Promise<string> {
    let plaintext: Buffer | undefined;

    try {
      const binding = ProgressBindingSchema.parse(input);
      const event = parseProgress(binding, value);

      plaintext = Buffer.from(JSON.stringify(event), "utf8");

      return await encryptor.encrypt(plaintext, options(binding));
    } catch {
      throw new AppError(
        "service_unavailable",
        "Assistant data protection is unavailable.",
      );
    } finally {
      plaintext?.fill(0);
    }
  }

  async function decrypt(
    input: AssistantProgressBinding,
    ciphertext: string,
  ): Promise<AssistantJobProgressEvent> {
    let plaintext: Buffer | undefined;

    try {
      const binding = ProgressBindingSchema.parse(input);

      plaintext = await encryptor.decrypt(ciphertext, options(binding));

      return parseProgress(
        binding,
        JSON.parse(plaintext.toString("utf8")),
      );
    } catch {
      throw new AppError(
        "service_unavailable",
        "Assistant data protection is unavailable.",
      );
    } finally {
      plaintext?.fill(0);
    }
  }

  return { encrypt, decrypt };
}

export type AssistantProgressEncryption = ReturnType<
  typeof createAssistantProgressEncryption
>;