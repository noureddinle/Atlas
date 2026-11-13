import { pageLimit } from "../../shared/validation.js";
import type { CheckoutOriginScope, ListCheckoutOriginsInput } from "./types.js";

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: URL input must reject control characters.
const ORIGIN_PATTERN = /^https?:\/\/[^/?#@*\\\s\u0000-\u001f\u007f]+\/?$/i;
const MAX_ORIGIN_BYTES = 2048;

function assertMode(mode: CheckoutOriginScope["mode"]): void {
  if (mode !== "test" && mode !== "live") {
    throw new RangeError("Checkout origin mode must be test or live");
  }
}

export function normalizeCheckoutOriginUuid(value: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new RangeError("Checkout origin identifiers must be UUIDs");
  }

  return value.toLowerCase();
}

export function normalizeCheckoutOriginScope(input: CheckoutOriginScope): CheckoutOriginScope {
  assertMode(input.mode);

  return {
    merchant_id: normalizeCheckoutOriginUuid(input.merchant_id),
    mode: input.mode,
  };
}

export function normalizeCheckoutOrigin(value: string, mode: CheckoutOriginScope["mode"]): string {
  assertMode(mode);

  if (
    typeof value !== "string" ||
    Buffer.byteLength(value, "utf8") > MAX_ORIGIN_BYTES ||
    !ORIGIN_PATTERN.test(value)
  ) {
    throw new RangeError(
      "Checkout origin must be an HTTP(S) origin without credentials, paths, queries or wildcards",
    );
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new RangeError("Checkout origin must be a valid HTTP(S) origin");
  }

  if (mode === "live" && url.protocol !== "https:") {
    throw new RangeError("Live checkout origins must use HTTPS");
  }

  if (url.hostname.includes("*") || Buffer.byteLength(url.origin, "utf8") > MAX_ORIGIN_BYTES) {
    throw new RangeError("Checkout origin must contain a valid host within 2048 bytes");
  }

  return url.origin;
}

export function normalizeCheckoutOriginListInput(input: ListCheckoutOriginsInput) {
  const scope = normalizeCheckoutOriginScope(input);

  if (input.active !== undefined && typeof input.active !== "boolean") {
    throw new RangeError("Checkout origin active filter must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Checkout origins"),
    ...(input.active !== undefined ? { active: input.active } : {}),
    ...(input.after_checkout_origin_id !== undefined
      ? {
          after_checkout_origin_id: normalizeCheckoutOriginUuid(input.after_checkout_origin_id),
        }
      : {}),
  };
}
