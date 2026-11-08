import { sha256 } from "@software/crypto";
import { MAX_IDEMPOTENT_RESPONSE_BYTES } from "@software/db";
import { z } from "zod";
import type {
  IdempotencyPayload,
  IdempotencyResponseBinding,
  IdempotencyResponseEncryption,
} from "./types.js";

const CONTEXT = "idempotency_response";

const EncryptedResponseSchema = z.strictObject({
  format: z.literal("encrypted-v1"),
  ciphertext: z
    .string()
    .min(1)
    .max(MAX_IDEMPOTENT_RESPONSE_BYTES),
});

function encryptionOptions(binding: IdempotencyResponseBinding) {
  const owner =
    binding.user_id !== undefined
      ? ["user", binding.user_id.toLowerCase()]
      : [
          "merchant",
          binding.merchant_id.toLowerCase(),
          binding.mode,
        ];

  const digest = sha256(
    JSON.stringify([
      "idempotency_response",
      "v1",
      owner,
      binding.idempotency_key,
      binding.request_hash,
      binding.request_method,
      binding.request_path,
      binding.response_code,
    ]),
  );

  return {
    context: CONTEXT,
    aad: `idempotency_response:${digest}`,
  };
}

export async function encryptIdempotencyResponse(
  body: IdempotencyPayload,
  binding: IdempotencyResponseBinding,
  encryptor: IdempotencyResponseEncryption,
): Promise<IdempotencyPayload> {
  const serialized = JSON.stringify(body);

  if (serialized === undefined) {
    throw new Error(
      "Idempotent response is not JSON-serializable",
    );
  }

  const plaintext = Buffer.from(serialized, "utf8");

  try {
    if (plaintext.length > MAX_IDEMPOTENT_RESPONSE_BYTES) {
      throw new RangeError(
        "Idempotent response exceeds the storage limit",
      );
    }

    const ciphertext = await encryptor.encrypt(
      plaintext,
      encryptionOptions(binding),
    );

    return {
      format: "encrypted-v1",
      ciphertext,
    };
  } finally {
    plaintext.fill(0);
  }
}

export async function decryptIdempotencyResponse(
  stored: IdempotencyPayload,
  binding: IdempotencyResponseBinding,
  encryptor: IdempotencyResponseEncryption,
): Promise<unknown> {
  const parsed = EncryptedResponseSchema.safeParse(stored);

  if (!parsed.success) {
    throw new Error(
      "An encrypted idempotent response was expected",
    );
  }

  let plaintext: Buffer | undefined;

  try {
    plaintext = await encryptor.decrypt(
      parsed.data.ciphertext,
      encryptionOptions(binding),
    );

    const body: unknown = JSON.parse(
      plaintext.toString("utf8"),
    );

    return body;
  } catch {
    throw new Error(
      "Encrypted idempotent response could not be decoded",
    );
  } finally {
    plaintext?.fill(0);
  }
}