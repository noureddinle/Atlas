import {
  HttpsUrlSchema,
  type PaymentLink as PaymentLinkDto,
  PaymentLinkSchema,
  type PublicPaymentLink as PublicPaymentLinkDto,
  PublicPaymentLinkSchema,
} from "@software/contract";
import type { PaymentLink, PublicPaymentLink } from "@software/db";

export function toPaymentLinkDto(link: PaymentLink, url: string): PaymentLinkDto {
  return PaymentLinkSchema.parse({
    id: link.id,
    merchantId: link.merchant_id,
    mode: link.mode,
    slug: link.slug,
    title: link.title,
    amountMinor: link.amount_minor?.toString() ?? null,
    currency: link.currency,
    taxCalculation: link.tax_calculation,
    defaultTaxRateId: link.default_tax_rate_id,
    active: link.active,
    expiresAt: link.expires_at?.toISOString() ?? null,
    createdAt: link.created_at.toISOString(),
    url,
  });
}

export function toPublicPaymentLinkDto(link: PublicPaymentLink): PublicPaymentLinkDto {
  return PublicPaymentLinkSchema.parse({
    slug: link.slug,
    title: link.title,
    merchantDisplayName: link.merchant_display_name,
    amountMinor: link.amount_minor?.toString() ?? null,
    currency: link.currency,
    expiresAt: link.expires_at?.toISOString() ?? null,
  });
}

/** Validate the configured public page prefix and map links to DTOs with their public URL. */
export function createPaymentLinkDtoMapper(publicPaymentLinkBaseUrl: string) {
  const configuredUrl = HttpsUrlSchema.safeParse(publicPaymentLinkBaseUrl);

  if (!configuredUrl.success) {
    throw new Error("Invalid public payment link base URL");
  }

  const baseUrl = new URL(configuredUrl.data);

  if (baseUrl.search || baseUrl.hash) {
    throw new Error("Public payment link base URL must not contain a query or fragment");
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;

  function toDto(link: PaymentLink): PaymentLinkDto {
    const url = new URL(encodeURIComponent(link.slug), baseUrl).href;

    return toPaymentLinkDto(link, url);
  }

  return toDto;
}

export type PaymentLinkDtoMapper = ReturnType<typeof createPaymentLinkDtoMapper>;
