import type { ApiKeyPermission, CreateApiKeyInput } from "./types.js";

// pots:read and pots:write are withdrawn: account management is session-only.
export const apiKeyPermissions = [
  "payments:read",
  "payments:write",
  "payment_links:read",
  "payment_links:write",
  "checkout:read",
  "checkout:write",
  "refunds:read",
  "refunds:write",
  "wallets:read",
  "earmarks:read",
  "earmarks:write",
  "payouts:read",
  "payouts:write",
  "webhooks:read",
  "webhooks:write",
  "customers:read",
  "customers:write",
  "products:read",
  "products:write",
  "prices:read",
  "prices:write",
  "plans:read",
  "plans:write",
  "invoices:read",
  "invoices:write",
  "subscriptions:read",
  "subscriptions:write",
  "tax_rates:read",
  "tax_rates:write",
] as const satisfies readonly ApiKeyPermission[];

export function assertApiKeyHash(value: string): void {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new RangeError("API key hash must be a lowercase SHA-256 hex digest");
  }
}

export function assertApiKeyPermission(value: ApiKeyPermission): void {
  if (!apiKeyPermissions.some((permission) => permission === value)) {
    throw new RangeError("Unknown API key permission");
  }
}

export function assertApiKeyPermissions(values: readonly ApiKeyPermission[]): void {
  if (!Array.isArray(values) || values.length === 0 || new Set(values).size !== values.length) {
    throw new RangeError("API key permissions must be a nonempty list without duplicates");
  }
  for (const value of values) assertApiKeyPermission(value);
}

export function assertApiKeyLabel(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("API key label must not be blank");
  }
}

export function assertCreateApiKeyInput(input: CreateApiKeyInput): void {
  assertApiKeyHash(input.key_hash);
  assertApiKeyLabel(input.label);
  assertApiKeyPermissions(input.permissions);
  if (!/^sk_[A-Za-z0-9]{13}$/.test(input.prefix)) {
    throw new RangeError("API key display prefix must contain the first 16 key characters");
  }
  if (!Number.isSafeInteger(input.ttl_seconds) || input.ttl_seconds <= 0) {
    throw new RangeError("API key duration must be a positive safe integer in seconds");
  }
}
