// Internal helpers shared by the integration repositories (callbacks, outbox,
// webhooks, payment links, checkout, idempotency, monitoring). Not exported
// from the package: each repository re-exposes only its own types.
import type { JsonObject, JsonValue } from "../../generated/db.js";
import type { Merchant } from "../merchants/types.js";

export function pageLimit(value: number | undefined, label: string): number {
  const limit = value ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError(`${label} page limit must be between 1 and 100`);
  }
  return limit;
}

export function batchLimit(value: number | undefined, label: string, max = 500): number {
  const limit = value ?? 100;
  if (!Number.isInteger(limit) || limit < 1 || limit > max) {
    throw new RangeError(`${label} batch size must be between 1 and ${max}`);
  }
  return limit;
}

export function assertTechnicalCode(value: string, label: string): void {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_.:-]{0,63}$/.test(value)) {
    throw new RangeError(`${label} must be a lowercase technical code`);
  }
}

export function assertPrintableKey(value: string, label: string, maxLength = 255): void {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > maxLength ||
    !/^[!-~]+$/.test(value)
  ) {
    throw new RangeError(
      `${label} must contain 1-${maxLength} printable non-space ASCII characters`,
    );
  }
}

export function assertSha256Hex(value: string, label: string): void {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new RangeError(`${label} must be a lowercase SHA-256 hex digest`);
  }
}

export function assertBigintId(value: bigint, label: string): void {
  if (typeof value !== "bigint" || value < 1n || value > 9223372036854775807n) {
    throw new RangeError(`${label} must be a positive BIGINT`);
  }
}

export function assertValidDate(value: Date, label: string): void {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new RangeError(`${label} must be a valid Date`);
  }
}

// HTTPS only, no embedded credentials. Resolving the host and refusing private
// or link-local addresses (SSRF) is the caller's job at request time.
export function assertHttpsUrl(value: string, label: string): void {
  assertUrl(value, label, ["https:"], "HTTPS");
}

// Browser redirect URLs also support HTTP for local integrations. Never use
// this for webhook destinations or hosted paymentProvider pages.
export function assertHttpUrl(value: string, label: string): void {
  assertUrl(value, label, ["http:", "https:"], "HTTP(S)");
}

function assertUrl(
  value: string,
  label: string,
  protocols: readonly string[],
  scheme: string,
): void {
  if (typeof value !== "string" || value.length > 2048) {
    throw new RangeError(`${label} must be an ${scheme} URL of at most 2048 characters`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new RangeError(`${label} must be an ${scheme} URL of at most 2048 characters`);
  }
  if (
    !protocols.includes(url.protocol) ||
    url.hostname === "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new RangeError(`${label} must be an ${scheme} URL without credentials`);
  }
}

export function jsonByteLength(value: JsonValue): number {
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    throw new RangeError("Value must be JSON-serializable (no bigint, cycles or functions)");
  }
  if (text === undefined) throw new RangeError("Value must be JSON-serializable");
  return Buffer.byteLength(text, "utf8");
}

export function assertJsonObject(value: JsonObject, label: string, maxBytes: number): void {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RangeError(`${label} must be a JSON object`);
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new RangeError(`${label} must be a plain JSON object`);
  }
  if (jsonByteLength(value) > maxBytes) {
    throw new RangeError(`${label} must serialize to at most ${maxBytes} bytes`);
  }
}

export function assertJsonValue(value: JsonValue, label: string, maxBytes: number): void {
  if (jsonByteLength(value) > maxBytes) {
    throw new RangeError(`${label} must serialize to at most ${maxBytes} bytes`);
  }
}

// Same admission rule as API keys and paymentProvider accounts: suspended/rejected
// merchants cannot configure anything; live mode requires an approved merchant.
export function merchantMayOperate(merchant: Merchant | undefined, mode: "test" | "live"): boolean {
  return (
    merchant !== undefined &&
    merchant.status !== "suspended" &&
    merchant.status !== "rejected" &&
    (mode === "test" || merchant.status === "approved")
  );
}
