import { createHash } from "node:crypto";

export const MAX_CALLBACK_BODY_BYTES = 256 * 1024;

export function fingerprintCallbackBody(rawBody: string) {
  if (typeof rawBody !== "string") {
    throw new RangeError("Callback body must be a string");
  }

  const bodyBytes = Buffer.byteLength(rawBody, "utf8");

  if (bodyBytes > MAX_CALLBACK_BODY_BYTES) {
    throw new RangeError("Callback body exceeds the storage input limit");
  }

  return {
    body_sha256: createHash("sha256").update(rawBody, "utf8").digest("hex"),
    body_bytes: bodyBytes,
  };
}
