import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { assertPrintableKey } from "../shared/validation.js";
import type { CallbackHeaders, RecordPaymentProviderCallbackInput } from "./types.js";

export const MAX_CALLBACK_BODY_BYTES = 256 * 1024;

/** Delay before retry n+1 after failed processing attempt n. */
export const CALLBACK_RETRY_SCHEDULE_SECONDS = [30, 120, 600, 1800, 3600, 21600, 86400] as const;
/** After this many failed processing attempts the callback is dead-lettered. */
export const MAX_CALLBACK_ATTEMPTS = CALLBACK_RETRY_SCHEDULE_SECONDS.length + 1;

const MAX_HEADERS = 32;
const MAX_HEADER_VALUE = 1024;

// Credentials and session material must never be persisted with a callback.
const forbiddenHeaders = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
]);

/** Prefix reserved for invalid-signature rows, which never participate in dedupe. */
export const REJECTED_DEDUPE_PREFIX = "rejected:";

export function assertCallbackHeaders(headers: CallbackHeaders): void {
  if (typeof headers !== "object" || headers === null || Array.isArray(headers)) {
    throw new RangeError("Callback headers must be an object of header name to value");
  }
  const entries = Object.entries(headers);
  if (entries.length > MAX_HEADERS) {
    throw new RangeError(`Callback headers must contain at most ${MAX_HEADERS} entries`);
  }
  for (const [name, value] of entries) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
      throw new RangeError("Callback header names must be lowercase tokens");
    }
    if (forbiddenHeaders.has(name)) {
      throw new RangeError("Callback headers must not include credentials or cookies");
    }
    if (typeof value !== "string" || value.length > MAX_HEADER_VALUE) {
      throw new RangeError(
        `Callback header values must be strings of at most ${MAX_HEADER_VALUE} characters`,
      );
    }
  }
}

export function assertRecordCallbackInput(input: RecordPaymentProviderCallbackInput): void {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.signature_valid !== "boolean") {
    throw new RangeError("Callback signature result must be boolean");
  }
  if (
    typeof input.raw_body !== "string" ||
    Buffer.byteLength(input.raw_body, "utf8") > MAX_CALLBACK_BODY_BYTES
  ) {
    throw new RangeError(
      `Callback body must be a string of at most ${MAX_CALLBACK_BODY_BYTES} bytes`,
    );
  }
  assertCallbackHeaders(input.headers);
  if (input.signature_valid) {
    assertPrintableKey(input.dedupe_key, "Callback dedupe key");
    if (input.dedupe_key.startsWith(REJECTED_DEDUPE_PREFIX)) {
      throw new RangeError(`Callback dedupe keys must not start with "${REJECTED_DEDUPE_PREFIX}"`);
    }
  }
}
