import { CryptoError } from "./errors.js";

const B64URL_RE = /^[A-Za-z0-9_-]*$/;

export function toBase64Url(data: Uint8Array): string {
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("base64url");
}

export function fromBase64Url(value: string, label = "value"): Buffer {
  if (typeof value !== "string" || !B64URL_RE.test(value)) {
    throw new CryptoError("INVALID_FORMAT", `${label} is not valid base64url`);
  }
  const buf = Buffer.from(value, "base64url");
  // Canonical encoding only: one byte string ↔ one text form (no malleable spare bits).
  if (buf.toString("base64url") !== value) {
    throw new CryptoError("INVALID_FORMAT", `${label} is not canonical base64url`);
  }
  return buf;
}

/** Decode a key given as base64 / base64url and check its length. */
export function decodeKey(value: string, expectedBytes: number, label: string): Buffer {
  const trimmed = value.trim();
  const buf = /[+/=]/.test(trimmed)
    ? Buffer.from(trimmed, "base64")
    : Buffer.from(trimmed, "base64url");
  if (buf.length !== expectedBytes) {
    throw new CryptoError(
      "CONFIG_ERROR",
      `${label} must decode to ${expectedBytes} bytes (got ${buf.length})`,
    );
  }
  return buf;
}

export function toBuffer(data: string | Uint8Array): Buffer {
  return typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
}
