import { isUtf8 } from "node:buffer";
import { UuidSchema } from "@software/contract";
import { MAX_CALLBACK_BODY_BYTES } from "@software/db";
import { AppError } from "@software/shared";

export function parseCallbackPaymentId(paymentId: string): string {
  const identifier = UuidSchema.safeParse(paymentId);

  if (!identifier.success) {
    throw new AppError("validation_error", "Invalid callback payment identifier.");
  }

  return identifier.data;
}

/** The raw body is verified byte-for-byte, so it must stay an unparsed, bounded UTF-8 buffer. */
export function assertCallbackBody(rawBody: Buffer): void {
  if (
    !Buffer.isBuffer(rawBody) ||
    rawBody.byteLength > MAX_CALLBACK_BODY_BYTES ||
    !isUtf8(rawBody)
  ) {
    throw new AppError("validation_error", "Callback body must be bounded, valid UTF-8.");
  }
}
