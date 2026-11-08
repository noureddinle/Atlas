import {
  MAX_PAYMENT_LINK_SLUG_LENGTH,
  MAX_PAYMENT_LINK_TITLE_LENGTH,
  MIN_PAYMENT_LINK_SLUG_LENGTH,
  PAYMENT_LINK_SLUG_PATTERN,
} from "@software/shared/payment-links";
import { MAX_LEDGER_AMOUNT } from "../ledger/validation.js";
import { assertValidDate } from "../shared/validation.js";
import type { CreatePaymentLinkInput } from "./types.js";

export const MAX_PAYMENT_LINK_LIFETIME_DAYS = 365;

export function assertPaymentLinkSlug(value: string): void {
  if (
    typeof value !== "string" ||
    value.length < MIN_PAYMENT_LINK_SLUG_LENGTH ||
    value.length > MAX_PAYMENT_LINK_SLUG_LENGTH ||
    !PAYMENT_LINK_SLUG_PATTERN.test(value)
  ) {
    throw new RangeError(
      `Payment link slug must be ${MIN_PAYMENT_LINK_SLUG_LENGTH}-${MAX_PAYMENT_LINK_SLUG_LENGTH} URL-safe characters`,
    );
  }
}

export function assertPaymentLinkTitle(value: string): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > MAX_PAYMENT_LINK_TITLE_LENGTH ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new RangeError(
      `Payment link title must be 1-${MAX_PAYMENT_LINK_TITLE_LENGTH} characters without control characters`,
    );
  }
}

export function assertCreatePaymentLinkInput(input: CreatePaymentLinkInput): void {
  assertPaymentLinkSlug(input.slug);
  assertPaymentLinkTitle(input.title);
  if (input.currency !== "MAD") throw new RangeError("Payment links currently support MAD only");
  if (
    input.amount_minor !== null &&
    (typeof input.amount_minor !== "bigint" ||
      input.amount_minor <= 0n ||
      input.amount_minor > MAX_LEDGER_AMOUNT)
  ) {
    throw new RangeError("Payment link amount must be positive BIGINT centimes or null");
  }
  if (input.expires_at != null) assertValidDate(input.expires_at, "Payment link expiry");
}
