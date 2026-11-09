import { type PayCheckoutResponse, PayCheckoutResponseSchema } from "@software/contract";
import type { CheckoutSessionTarget } from "@software/db";
import { AppError } from "@software/shared";
import type { IdempotencyResponseEncryption } from "../../idempotency/index.js";

type Binding = CheckoutSessionTarget & { payment_id: string };

function options(binding: Binding) {
  return {
    context: "checkout_redirect",
    aad: JSON.stringify([
      "checkout_redirect",
      "v1",
      binding.merchant_id,
      binding.mode,
      binding.checkout_session_id,
      binding.payment_id,
    ]),
  };
}

export async function encryptCheckoutRedirect(
  response: PayCheckoutResponse,
  binding: Binding,
  encryptor: IdempotencyResponseEncryption,
): Promise<string> {
  const plaintext = Buffer.from(JSON.stringify(PayCheckoutResponseSchema.parse(response)), "utf8");
  try {
    // Leave room for envelope/base64 expansion in the shared 256 KiB HTTP cache.
    if (plaintext.length > 128 * 1024) {
      throw new AppError(
        "gateway_error",
        "Payment provider returned an oversized hosted redirect.",
      );
    }
    return await encryptor.encrypt(plaintext, options(binding));
  } finally {
    plaintext.fill(0);
  }
}

export async function decryptCheckoutRedirect(
  ciphertext: string,
  binding: Binding,
  encryptor: IdempotencyResponseEncryption,
): Promise<PayCheckoutResponse> {
  let plaintext: Buffer | undefined;
  try {
    plaintext = await encryptor.decrypt(ciphertext, options(binding));
    return PayCheckoutResponseSchema.parse(JSON.parse(plaintext.toString("utf8")));
  } catch {
    throw new Error("Stored checkout redirect could not be decoded");
  } finally {
    plaintext?.fill(0);
  }
}
