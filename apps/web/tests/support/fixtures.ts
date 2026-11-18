import type { MerchantTaxSettings, TaxRate } from "@software/contract";

export const ids = {
  merchantA: "6f0c3c52-1d3a-4c5e-9a3f-1b2c3d4e5f60",
  merchantB: "7a1d4d63-2e4b-4d6f-8b40-2c3d4e5f6071",
  productA: "8b2e5e74-3f5c-4e70-9c51-3d4e5f607182",
  productB: "9c3f6f85-4061-4f81-8d62-4e5f60718293",
  sessionOne: "a1b2c3d4-0001-4000-8000-000000000001",
  sessionTwo: "a1b2c3d4-0002-4000-8000-000000000002",
  user: "b1c2d3e4-0003-4000-8000-000000000003",
  chatRun: "c1d2e3f4-0004-4000-8000-000000000004",
  taxRateA: "d1e2f3a4-0005-4000-8000-000000000005",
  taxRateB: "d1e2f3a4-0006-4000-8000-000000000006",
} as const;

export const tokens = {
  one: "token-one-0123456789abcdefghijklmnopqrstuv",
  two: "token-two-0123456789abcdefghijklmnopqrstuv",
} as const;

const at = "2026-11-13T10:00:00.000Z";

export function taxRate(id: string, merchantId: string, mode: "test" | "live" = "test"): TaxRate {
  return {
    id,
    merchantId,
    mode,
    displayName: "TVA",
    description: null,
    percentage: "20.00",
    inclusive: false,
    country: "MA",
    active: true,
    createdAt: at,
    updatedAt: at,
  };
}

export function merchantTaxSettings(
  merchantId: string,
  mode: "test" | "live" = "test",
  defaultTaxRateId: string | null = ids.taxRateA,
): MerchantTaxSettings {
  return { merchantId, mode, defaultTaxRateId };
}

export function product(id: string, merchantId: string, mode: "test" | "live" = "test") {
  return {
    id,
    merchantId,
    mode,
    name: `Product ${id.slice(0, 4)}`,
    description: null,
    imageUrl: null,
    active: true,
    metadata: {},
    createdAt: at,
    updatedAt: at,
  };
}

export function page<T>(items: T[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

export function session(id: string) {
  return { id, createdAt: at, expiresAt: at, idleExpiresAt: at, lastSeenAt: at };
}

export function user() {
  return {
    id: ids.user,
    email: "merchant@example.test",
    fullName: "Synthetic Merchant",
    phone: null,
    preferredLang: "fr",
    emailVerifiedAt: at,
    createdAt: at,
    updatedAt: at,
  };
}

export function authentication(sessionId: string, token: string) {
  return { user: user(), session: session(sessionId), token, tokenType: "Bearer" };
}

type ChatRunStatus = "queued" | "running" | "succeeded" | "failed";

export function chatRun(status: ChatRunStatus, merchantId: string = ids.merchantA) {
  const base = { id: ids.chatRun, merchantId, mode: "test", createdAt: at, updatedAt: at };
  switch (status) {
    case "queued":
      return {
        ...base,
        status,
        startedAt: null,
        completedAt: null,
        result: null,
        failureCode: null,
      };
    case "running":
      return { ...base, status, startedAt: at, completedAt: null, result: null, failureCode: null };
    case "succeeded":
      return {
        ...base,
        status,
        startedAt: at,
        completedAt: at,
        result: { reply: "Done.", citations: [], actions: [] },
        failureCode: null,
      };
    case "failed":
      return {
        ...base,
        status,
        startedAt: at,
        completedAt: at,
        result: null,
        failureCode: "chat_unavailable",
      };
  }
}

export function browserAuthentication(sessionId: string, csrfToken = "c".repeat(43)) {
  return { user: user(), session: session(sessionId), csrfToken };
}
