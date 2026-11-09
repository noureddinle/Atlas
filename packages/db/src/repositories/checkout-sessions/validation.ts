import {
  MAX_CHECKOUT_ITEM_QUANTITY,
  MAX_CHECKOUT_LIFETIME_SECONDS,
  MAX_CHECKOUT_LINE_ITEMS,
  MIN_CHECKOUT_LIFETIME_SECONDS,
} from "@software/shared";
import { MAX_LEDGER_AMOUNT } from "../ledger/validation.js";
import { assertHttpsUrl, assertHttpUrl, assertSha256Hex } from "../shared/validation.js";
import type { CheckoutLineItemInput, CreateCheckoutSessionInput } from "./types.js";

export { MAX_CHECKOUT_LIFETIME_SECONDS, MIN_CHECKOUT_LIFETIME_SECONDS };

const locales = ["fr", "ar", "ary", "en"] as const;
// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/;

function assertText(value: string, label: string, max: number): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > max ||
    CONTROL.test(value)
  ) {
    throw new RangeError(`${label} must be 1-${max} characters without control characters`);
  }
}

export function assertLineItems(items: readonly CheckoutLineItemInput[]): bigint {
  if (!Array.isArray(items) || items.length > MAX_CHECKOUT_LINE_ITEMS) {
    throw new RangeError(`Checkout sessions accept at most ${MAX_CHECKOUT_LINE_ITEMS} line items`);
  }
  let total = 0n;
  for (const item of items) {
    assertText(item.name, "Line item name", 200);
    if (
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > MAX_CHECKOUT_ITEM_QUANTITY
    ) {
      throw new RangeError(
        `Line item quantity must be an integer between 1 and ${MAX_CHECKOUT_ITEM_QUANTITY}`,
      );
    }
    if (
      typeof item.unit_amount_minor !== "bigint" ||
      item.unit_amount_minor < 0n ||
      item.unit_amount_minor > MAX_LEDGER_AMOUNT
    ) {
      throw new RangeError("Line item unit amount must be non-negative BIGINT centimes");
    }
    if (item.image_url != null) assertHttpsUrl(item.image_url, "Line item image URL");
    total += item.unit_amount_minor * BigInt(item.quantity);
    if (total > MAX_LEDGER_AMOUNT) throw new RangeError("Line item total exceeds BIGINT centimes");
  }
  return total;
}

export function assertCreateCheckoutInput(input: CreateCheckoutSessionInput): void {
  assertSha256Hex(input.public_token_hash, "Checkout token digest");
  if (input.currency !== "MAD")
    throw new RangeError("Checkout sessions currently support MAD only");
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  ) {
    throw new RangeError("Checkout amount must be positive BIGINT centimes");
  }
  if (input.line_items !== undefined) {
    const total = assertLineItems(input.line_items);
    if (input.line_items.length > 0 && total !== input.amount_minor) {
      throw new RangeError("Checkout amount must equal the total of its line items");
    }
  }
  if (input.locale !== undefined && !locales.includes(input.locale)) {
    throw new RangeError("Checkout locale must be one of fr, ar, ary, en");
  }
  if (input.success_url !== undefined) assertHttpUrl(input.success_url, "Checkout success URL");
  if (input.cancel_url !== undefined) assertHttpUrl(input.cancel_url, "Checkout cancel URL");

  assertCheckoutCustomer(input.customer ?? {});

  const branding = input.branding ?? {};
  if (typeof branding !== "object" || branding === null || Array.isArray(branding)) {
    throw new RangeError("Checkout branding must be an object");
  }
  for (const key of Object.keys(branding)) {
    if (key !== "color" && key !== "logo_url")
      throw new RangeError("Checkout branding accepts color and logo_url only");
  }
  if (
    branding.color !== undefined &&
    (typeof branding.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(branding.color))
  ) {
    throw new RangeError('Checkout branding color must look like "#1A2B3C"');
  }
  if (branding.logo_url !== undefined) assertHttpsUrl(branding.logo_url, "Checkout logo URL");

  const metadata = input.metadata ?? {};
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata))
    throw new RangeError("Checkout metadata must be an object of string values");
  if (Object.keys(metadata).length > 20)
    throw new RangeError("Checkout metadata accepts at most 20 keys");
  for (const [key, value] of Object.entries(metadata)) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(key))
      throw new RangeError("Checkout metadata keys must be 1-40 word characters");
    if (typeof value !== "string" || value.length > 500)
      throw new RangeError("Checkout metadata values must be strings of at most 500 characters");
  }
  const lifetime = input.expires_in_seconds ?? MAX_CHECKOUT_LIFETIME_SECONDS;
  if (
    !Number.isInteger(lifetime) ||
    lifetime < MIN_CHECKOUT_LIFETIME_SECONDS ||
    lifetime > MAX_CHECKOUT_LIFETIME_SECONDS
  ) {
    throw new RangeError("Checkout lifetime must be between 5 minutes and 24 hours");
  }
}

export function assertCheckoutCustomer(
  customer: NonNullable<CreateCheckoutSessionInput["customer"]>,
): void {
  if (customer.email !== undefined) {
    if (
      typeof customer.email !== "string" ||
      customer.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)
    ) {
      throw new RangeError("Customer email is invalid");
    }
  }
  if (
    customer.phone !== undefined &&
    (typeof customer.phone !== "string" || !/^\+[1-9]\d{6,14}$/.test(customer.phone))
  ) {
    throw new RangeError("Customer phone must be in E.164 format");
  }
  if (customer.name !== undefined) assertText(customer.name, "Customer name", 200);
}
