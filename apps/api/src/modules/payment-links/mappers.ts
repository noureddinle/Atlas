import {
  type PaymentLink as PaymentLinkDto,
  PaymentLinkSchema,
  type PublicPaymentLink as PublicPaymentLinkDto,
  PublicPaymentLinkSchema,
} from "@software/contract";
import type { PaymentLink, PublicPaymentLink } from "@software/db";

export function toPaymentLinkDto(
  link: PaymentLink,
  url: string,
): PaymentLinkDto {
  return PaymentLinkSchema.parse({
    id: link.id,
    merchantId: link.merchant_id,
    mode: link.mode,
    slug: link.slug,
    title: link.title,
    amountMinor: link.amount_minor?.toString() ?? null,
    currency: link.currency,
    active: link.active,
    expiresAt: link.expires_at?.toISOString() ?? null,
    createdAt: link.created_at.toISOString(),
    url,
  });
}

export function toPublicPaymentLinkDto(
  link: PublicPaymentLink,
): PublicPaymentLinkDto {
  return PublicPaymentLinkSchema.parse({
    slug: link.slug,
    title: link.title,
    merchantDisplayName: link.merchant_display_name,
    amountMinor: link.amount_minor?.toString() ?? null,
    currency: link.currency,
    expiresAt: link.expires_at?.toISOString() ?? null,
  });
}