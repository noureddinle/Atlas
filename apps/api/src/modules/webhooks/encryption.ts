import { webhookSecretEncryptionOptions } from "@software/crypto";
import type { WebhookEndpointTarget } from "@software/db";
import { AppError } from "@software/shared";
import type { IdempotencyResponseEncryption } from "../../idempotency/index.js";

export async function encryptWebhookSecret(
  secret: string,
  target: WebhookEndpointTarget,
  encryptor: IdempotencyResponseEncryption,
): Promise<Buffer> {
  const plaintext = Buffer.from(secret, "utf8");
  try {
    const ciphertext = await encryptor.encrypt(
      plaintext,
      webhookSecretEncryptionOptions({
        merchantId: target.merchant_id,
        mode: target.mode,
        endpointId: target.endpoint_id,
      }),
    );
    const result = Buffer.from(ciphertext, "utf8");
    if (result.length > 4096) throw new Error("Encrypted webhook secret exceeds storage limit");
    return result;
  } catch {
    throw new AppError("service_unavailable", "Webhook secret protection is unavailable.");
  } finally {
    plaintext.fill(0);
  }
}
