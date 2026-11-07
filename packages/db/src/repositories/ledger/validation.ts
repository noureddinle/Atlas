import type { AuditActor } from "../audit-logs/types.js";
import { serializeAuditActor } from "../audit-logs/validation.js";
import type { LedgerEntryInput, LedgerScope, PostLedgerTransactionInput } from "./types.js";

export const MAX_LEDGER_AMOUNT = 9223372036854775807n;
export const MIN_LEDGER_BALANCE = -9223372036854775808n;
export const MAX_LEDGER_ENTRIES = 200;

const ledgerTypes = [
  "payment_captured",
  "payment_settled",
  "payout_requested",
  "payout_paid",
  "payout_failed",
  "refund",
  "hold",
  "release",
  "fee",
  "adjustment",
] as const;

export function normalizeLedgerUuid(value: string): string {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new RangeError("Ledger identifiers must be UUIDs");
  }
  return value.toLowerCase();
}

export function normalizeLedgerScope(input: LedgerScope): LedgerScope {
  if (input.mode !== "test" && input.mode !== "live") throw new RangeError("Unknown ledger mode");
  return { merchant_id: normalizeLedgerUuid(input.merchant_id), mode: input.mode };
}

export function ledgerIdempotencyKey(scope: LedgerScope, key: string): string {
  if (typeof key !== "string" || !/^[!-~]{1,255}$/.test(key)) {
    throw new RangeError(
      "Ledger idempotency key must contain 1-255 printable non-space ASCII characters",
    );
  }
  return `ledger:${scope.merchant_id}:${scope.mode}:${key}`;
}

export function normalizeLedgerActor(input: AuditActor): AuditActor {
  if (input.kind === "user" || input.kind === "api_key") {
    return { kind: input.kind, id: normalizeLedgerUuid(input.id) };
  }
  if (input.kind === "system") {
    const actor = { kind: "system" as const, name: input.name };
    serializeAuditActor(actor);
    return actor;
  }
  if (input.kind === "worker") {
    const actor = { kind: "worker" as const, name: input.name };
    serializeAuditActor(actor);
    return actor;
  }
  throw new RangeError("Unknown ledger actor");
}

export function assertLedgerReason(value: string): void {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_.:-]{0,127}$/.test(value)) {
    throw new RangeError("Ledger reason must be a technical event/reason code");
  }
}

export function compareLedgerEntries(a: LedgerEntryInput, b: LedgerEntryInput): number {
  for (const field of ["account_id", "currency", "direction"] as const) {
    if (a[field] < b[field]) return -1;
    if (a[field] > b[field]) return 1;
  }
  return a.amount_minor < b.amount_minor ? -1 : a.amount_minor > b.amount_minor ? 1 : 0;
}

export function normalizeLedgerEntries(values: readonly LedgerEntryInput[]): LedgerEntryInput[] {
  if (!Array.isArray(values) || values.length < 2 || values.length > MAX_LEDGER_ENTRIES) {
    throw new RangeError("Ledger postings require between 2 and 200 entries");
  }
  const balances = new Map<string, bigint>();
  const entries = values.map((entry) => {
    if (
      typeof entry.amount_minor !== "bigint" ||
      entry.amount_minor <= 0n ||
      entry.amount_minor > MAX_LEDGER_AMOUNT
    ) {
      throw new RangeError("Ledger entry amounts must be positive BIGINT centimes");
    }
    if (entry.direction !== "debit" && entry.direction !== "credit")
      throw new RangeError("Unknown ledger entry direction");
    if (typeof entry.currency !== "string" || !/^[A-Z]{3}$/.test(entry.currency))
      throw new RangeError("Ledger currency must contain three uppercase letters");
    balances.set(
      entry.currency,
      (balances.get(entry.currency) ?? 0n) +
        (entry.direction === "debit" ? entry.amount_minor : -entry.amount_minor),
    );
    return {
      account_id: normalizeLedgerUuid(entry.account_id),
      direction: entry.direction,
      amount_minor: entry.amount_minor,
      currency: entry.currency,
    };
  });
  if ([...balances.values()].some((balance) => balance !== 0n))
    throw new RangeError("Ledger entries must balance independently per currency");
  return entries.sort(compareLedgerEntries);
}

export function assertLedgerType(value: PostLedgerTransactionInput["type"]): void {
  if (!ledgerTypes.some((type) => type === value))
    throw new RangeError("Unknown ledger transaction type");
}
