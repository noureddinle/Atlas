import type { JsonObject } from "../../generated/db.js";
import { type AuditActor, serializeAuditActor } from "../audit-logs/index.js";
import { assertJsonObject, assertValidDate } from "./validation.js";

export const MAX_BILLING_AMOUNT = 9223372036854775807n;

export interface BillingScope {
  merchant_id: string;
  mode: "test" | "live";
}

export interface BillingAuditInput {
  actor: AuditActor;
  request_id?: string;
}

export function billingUuid(value: string): string {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new RangeError("Billing identifiers must be UUIDs");
  }
  return value.toLowerCase();
}

export function billingScope(input: BillingScope): BillingScope {
  if (input.mode !== "test" && input.mode !== "live") {
    throw new RangeError("Billing mode must be test or live");
  }
  return { merchant_id: billingUuid(input.merchant_id), mode: input.mode };
}

export function billingCurrency(value: string): string {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) {
    throw new RangeError("Billing currency must be three uppercase ASCII letters");
  }
  return value;
}

export function assertBillingAmount(value: bigint, label: string): void {
  if (typeof value !== "bigint" || value < 0n || value > MAX_BILLING_AMOUNT) {
    throw new RangeError(`${label} must be a nonnegative BIGINT amount`);
  }
}

export function assertBillingQuantity(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 2147483647) {
    throw new RangeError("Billing quantity must be a positive INTEGER");
  }
}

export function assertBillingText(
  value: string,
  label: string,
  max: number,
  noControls = false,
): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    [...value].length > max ||
    value.includes("\0") ||
    (noControls && /\p{Cc}/u.test(value))
  ) {
    throw new RangeError(`${label} must contain 1-${max} characters in the supported format`);
  }
}

export function assertBillingCiphertext(value: string): void {
  if (
    typeof value !== "string" ||
    value.includes("\0") ||
    Buffer.byteLength(value, "utf8") < 1 ||
    Buffer.byteLength(value, "utf8") > 65536
  ) {
    throw new RangeError("Billing ciphertext must contain 1-65536 UTF-8 bytes without NUL");
  }
}

export function assertBillingMetadata(value: JsonObject): void {
  assertJsonObject(value, "Billing metadata", 16 * 1024);
}

export function assertBillingPeriod(start: Date, end: Date): void {
  assertValidDate(start, "Billing period start");
  assertValidDate(end, "Billing period end");
  if (end.getTime() <= start.getTime())
    throw new RangeError("Billing period end must follow its start");
}

export function billingAuditContext(input: BillingAuditInput) {
  serializeAuditActor(input.actor);
  return {
    actor: input.actor,
    metadata: input.request_id === undefined ? {} : { request_id: billingUuid(input.request_id) },
  };
}
