import type { AtlasClientOptions } from "./options.js";

export type AtlasClientConfig = Required<AtlasClientOptions>;

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const MERCHANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function resolveTimeoutMs(timeoutMs = DEFAULT_TIMEOUT_MS): number {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new RangeError(`timeoutMs must be an integer between 1 and ${MAX_TIMEOUT_MS}.`);
  }
  return timeoutMs;
}

function resolveBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("baseUrl must be a valid absolute URL.");
  }

  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new TypeError("baseUrl must use HTTPS, except for HTTP on loopback hosts.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new TypeError("baseUrl must contain only the API origin.");
  }
  return url.origin;
}

export function resolveClientOptions(options: AtlasClientOptions): AtlasClientConfig {
  if (!options || typeof options !== "object") {
    throw new TypeError("Atlas client options are required.");
  }
  if (typeof options.apiKey !== "string" || !/^[!-~]+$/.test(options.apiKey)) {
    throw new TypeError("apiKey must be non-empty printable ASCII without whitespace.");
  }
  if (typeof options.merchantId !== "string" || !MERCHANT_ID_PATTERN.test(options.merchantId)) {
    throw new TypeError("merchantId must be a UUID.");
  }
  if (options.mode !== "test" && options.mode !== "live") {
    throw new TypeError('mode must be "test" or "live".');
  }

  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new TypeError("A fetch implementation is required.");
  }

  return Object.freeze({
    baseUrl: resolveBaseUrl(options.baseUrl),
    apiKey: options.apiKey,
    merchantId: options.merchantId.toLowerCase(),
    mode: options.mode,
    timeoutMs: resolveTimeoutMs(options.timeoutMs),
    fetch: fetchImpl.bind(globalThis),
  });
}