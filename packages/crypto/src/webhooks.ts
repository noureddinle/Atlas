import { createHmac } from "node:crypto";
import { safeEqual } from "./compare.js";
import { toBuffer } from "./encoding.js";
import { assertInput } from "./errors.js";
import type { EncryptOptions } from "./field-encryption.js";
import { randomToken } from "./random.js";

/**
 * Signatures for webhooks WE send to merchants.
 *
 * Header:  X-Signature: t=1731000000,v1=<hex hmac>
 * Signed:  "<t>.<raw request body>"   (HMAC-SHA256 with the endpoint secret)
 *
 * The timestamp stops replay of old requests. Several v1 values can be sent
 * during secret rotation; the receiver accepts any that matches.
 *
 * A captured request can still be replayed INSIDE the tolerance window:
 * receivers must also de-duplicate on the event id in the body (our docs and
 * SDKs must say so), exactly as with Stripe webhooks.
 */

export const WEBHOOK_SIGNATURE_HEADER = "X-Signature";
export const DEFAULT_TOLERANCE_SECONDS = 300;

export function generateWebhookSecret(): string {
  return `whsec_${randomToken(32)}`;
}

export interface SignWebhookInput {
  payload: string | Uint8Array;
  /** One secret, or several during rotation (newest first). */
  secrets: string | string[];
  /** Unix seconds. Defaults to now. */
  timestamp?: number;
}

export interface SignedWebhook {
  header: string;
  timestamp: number;
  signatures: string[];
}

export function signWebhook(input: SignWebhookInput): SignedWebhook {
  const secrets = normalizeSecrets(input.secrets);
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  assertInput(
    Number.isSafeInteger(timestamp) && timestamp > 0,
    "timestamp must be a positive integer (seconds)",
  );
  const signatures = secrets.map((s) => computeSignature(s, timestamp, input.payload));
  const header = [`t=${timestamp}`, ...signatures.map((sig) => `v1=${sig}`)].join(",");
  return { header, timestamp, signatures };
}

export type WebhookVerification =
  | { valid: true; timestamp: number }
  | {
      valid: false;
      reason: "MALFORMED_HEADER" | "TIMESTAMP_OUT_OF_RANGE" | "NO_MATCHING_SIGNATURE";
    };

export interface VerifyWebhookInput {
  payload: string | Uint8Array;
  header: string | undefined | null;
  secrets: string | string[];
  toleranceSeconds?: number;
  /** Unix seconds, for tests. */
  now?: number;
}

export function verifyWebhook(input: VerifyWebhookInput): WebhookVerification {
  const secrets = normalizeSecrets(input.secrets);
  const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const now = input.now ?? Math.floor(Date.now() / 1000);
  // NaN / Infinity / negative values would silently disable replay protection.
  assertInput(
    Number.isSafeInteger(tolerance) && tolerance > 0 && tolerance <= 3600,
    "toleranceSeconds must be an integer between 1 and 3600",
  );
  assertInput(Number.isSafeInteger(now) && now > 0, "now must be a positive integer (seconds)");

  const parsed = parseHeader(input.header);
  if (!parsed) return { valid: false, reason: "MALFORMED_HEADER" };
  if (Math.abs(now - parsed.timestamp) > tolerance)
    return { valid: false, reason: "TIMESTAMP_OUT_OF_RANGE" };

  // Compare every candidate (no early exit on the first secret) to keep timing uniform.
  let match = false;
  for (const secret of secrets) {
    const expected = computeSignature(secret, parsed.timestamp, input.payload);
    for (const sig of parsed.signatures) {
      if (safeEqual(expected, sig)) match = true;
    }
  }
  return match
    ? { valid: true, timestamp: parsed.timestamp }
    : { valid: false, reason: "NO_MATCHING_SIGNATURE" };
}

function computeSignature(secret: string, timestamp: number, payload: string | Uint8Array): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.`, "utf8")
    .update(toBuffer(payload))
    .digest("hex");
}

function parseHeader(
  header: string | undefined | null,
): { timestamp: number; signatures: string[] } | null {
  if (typeof header !== "string" || header.length === 0 || header.length > 4096) return null;
  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) return null;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") {
      if (!/^\d{1,12}$/.test(value) || timestamp !== undefined) return null;
      timestamp = Number(value);
    } else if (key === "v1") {
      if (!/^[0-9a-f]{64}$/.test(value)) return null;
      signatures.push(value);
    }
    // unknown keys are ignored for forward compatibility
  }
  if (timestamp === undefined || signatures.length === 0) return null;
  return { timestamp, signatures };
}

function normalizeSecrets(secrets: string | string[]): string[] {
  const list = Array.isArray(secrets) ? secrets : [secrets];
  assertInput(list.length > 0 && list.length <= 5, "provide 1 to 5 secrets");
  for (const s of list)
    assertInput(typeof s === "string" && s.length >= 16, "each secret must be at least 16 chars");
  return list;
}

/** Shared with the delivery worker; encrypt/decrypt secrets using the stored endpoint identity. */
export function webhookSecretEncryptionOptions(input: {
  merchantId: string;
  mode: "test" | "live";
  endpointId: string;
}): EncryptOptions {
  const merchant = input.merchantId.toLowerCase();
  const endpoint = input.endpointId.toLowerCase();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  assertInput(uuid.test(merchant) && uuid.test(endpoint), "invalid webhook encryption identity");
  assertInput(input.mode === "test" || input.mode === "live", "invalid webhook encryption mode");
  return {
    context: "webhook_secret",
    aad: `webhook_endpoint:v1:${merchant}:${input.mode}:${endpoint}`,
  };
}
