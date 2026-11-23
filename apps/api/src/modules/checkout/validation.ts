import {
  type CreateCheckoutSessionBody,
  CreateCheckoutSessionBodySchema,
  type CreatePriceCheckoutSessionBody,
  HttpUrlSchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

const MAX_INT64 = 9223372036854775807n;

function parseMinor(value: string): bigint {
  if (value.length > 19 || BigInt(value) > MAX_INT64) {
    throw new AppError("validation_error", "Checkout amount exceeds the supported range.");
  }

  return BigInt(value);
}

function normalizePriceCheckoutBody(
  input: CreatePriceCheckoutSessionBody,
): CreatePriceCheckoutSessionBody {
  return {
    ...input,
    walletId: input.walletId.toLowerCase(),
    priceId: input.priceId.toLowerCase(),
    customerId: input.customerId.toLowerCase(),
    quantity: input.quantity ?? 1,
    successUrl: new URL(input.successUrl).href,
    cancelUrl: new URL(input.cancelUrl).href,
    ...(input.defaultTaxRateId === undefined
      ? {}
      : { defaultTaxRateId: input.defaultTaxRateId?.toLowerCase() ?? null }),
  };
}

export function parseCreateBody(body: CreateCheckoutSessionBody): CreateCheckoutSessionBody {
  const parsed = CreateCheckoutSessionBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid checkout details.");
  }

  const input = parsed.data;
  if ("priceId" in input) {
    return normalizePriceCheckoutBody(input);
  }
  if ("invoiceId" in input)
    return {
      ...input,
      invoiceId: input.invoiceId.toLowerCase(),
      walletId: input.walletId.toLowerCase(),
      successUrl: new URL(input.successUrl).href,
      cancelUrl: new URL(input.cancelUrl).href,
    };
  const hasTaxSelection =
    input.defaultTaxRateId !== undefined ||
    input.lineItems?.some((item) => item.taxRateId !== undefined) === true;

  const amount = parseMinor(input.amountMinor);

  const lineItems = input.lineItems?.map((item) => ({
    name: item.name.trim(),
    quantity: item.quantity,
    unitAmountMinor: parseMinor(item.unitAmountMinor).toString(),
    ...(item.imageUrl === undefined ? {} : { imageUrl: item.imageUrl }),
    ...(item.taxRateId === undefined ? {} : { taxRateId: item.taxRateId?.toLowerCase() ?? null }),
  }));

  if (lineItems !== undefined) {
    const total = lineItems.reduce(
      (sum, item) => sum + BigInt(item.unitAmountMinor) * BigInt(item.quantity),
      0n,
    );

    if (input.taxCalculation !== "rates" && !hasTaxSelection && total !== amount) {
      throw new AppError("validation_error", "Checkout amount must equal the line-item total.");
    }
  }

  return {
    walletId: input.walletId.toLowerCase(),
    ...(input.customerId === undefined ? {} : { customerId: input.customerId.toLowerCase() }),
    amountMinor: amount.toString(),
    currency: input.currency,
    ...(input.taxCalculation === undefined ? {} : { taxCalculation: input.taxCalculation }),
    ...(input.defaultTaxRateId === undefined
      ? {}
      : { defaultTaxRateId: input.defaultTaxRateId?.toLowerCase() ?? null }),
    successUrl: new URL(input.successUrl).href,
    cancelUrl: new URL(input.cancelUrl).href,
    ...(input.locale === undefined ? {} : { locale: input.locale }),
    ...(input.expiresInSeconds === undefined ? {} : { expiresInSeconds: input.expiresInSeconds }),
    ...(lineItems === undefined ? {} : { lineItems }),
  };
}

export function assertRedirectOrigins(origins: readonly string[], urls: readonly string[]): void {
  const allowed = new Set<string>();

  for (const value of origins) {
    const parsed = HttpUrlSchema.safeParse(value);

    if (!parsed.success) {
      throw new Error("Invalid checkout redirect-origin configuration");
    }

    const url = new URL(parsed.data);

    if (url.pathname !== "/" || url.search || url.hash) {
      throw new Error("Checkout redirect origins must not contain paths, queries or fragments");
    }

    allowed.add(url.origin);
  }

  if (urls.some((value) => !allowed.has(new URL(value).origin))) {
    throw new AppError("validation_error", "Checkout return URL origin is not allowed.");
  }
}

export function parseUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

export function parseCheckoutOriginId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid checkout origin identifier.");
  }

  return parsed.data.toLowerCase();
}
