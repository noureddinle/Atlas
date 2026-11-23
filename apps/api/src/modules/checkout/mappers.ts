import {
  type CheckoutLineItem as CheckoutLineItemDto,
  CheckoutLineItemSchema,
  type CheckoutOrigin as CheckoutOriginDto,
  CheckoutOriginSchema,
  type CheckoutSession as CheckoutSessionDto,
  CheckoutSessionSchema,
  type PublicCheckoutSession as PublicCheckoutSessionDto,
  PublicCheckoutSessionSchema,
} from "@atlas/contract";
import type { CheckoutOrigin, CheckoutSession, PublicCheckoutSession } from "@atlas/db";

function toQuoteTotals(
  session: Pick<
    CheckoutSession,
    "subtotal_minor" | "discount_minor" | "tax_minor" | "inclusive_tax_minor" | "issuer_vat_status"
  >,
) {
  return {
    subtotalMinor: session.subtotal_minor.toString(),
    discountMinor: session.discount_minor.toString(),
    taxMinor: session.tax_minor.toString(),
    inclusiveTaxMinor: session.inclusive_tax_minor.toString(),
    issuerVatStatus: session.issuer_vat_status,
  };
}

export function toCheckoutSessionDto(session: CheckoutSession): CheckoutSessionDto {
  return CheckoutSessionSchema.parse({
    ...toQuoteTotals(session),
    id: session.id,
    merchantId: session.merchant_id,
    status: session.status,
    paymentId: session.payment_id,
    customerId: session.customer_id,
    paymentLinkId: session.payment_link_id,
    invoiceId: session.invoice_id,
    amountMinor: session.amount_minor.toString(),
    taxCalculation: session.tax_calculation,
    defaultTaxRateId: session.default_tax_rate_id,
    currency: session.currency,
    locale: session.locale,
    expiresAt: session.expires_at.toISOString(),
    completedAt: session.completed_at?.toISOString() ?? null,
    createdAt: session.created_at.toISOString(),
  });
}

function toCheckoutLineItemDto(
  item: PublicCheckoutSession["line_items"][number],
): CheckoutLineItemDto {
  return CheckoutLineItemSchema.parse({
    name: item.name,
    quantity: item.quantity,
    unitAmountMinor: item.unit_amount_minor.toString(),
    imageUrl: item.image_url,
    tax:
      item.tax === null
        ? null
        : {
            taxRateId: item.tax.tax_rate_id,
            displayName: item.tax.display_name,
            country: item.tax.country,
            percentage: item.tax.percentage.replace(/(\.\d{2})0+$/, "$1"),
            inclusive: item.tax.inclusive,
            taxableAmountMinor: item.tax.taxable_amount_minor.toString(),
            amountMinor: item.tax.amount_minor.toString(),
          },
  });
}

export function toPublicCheckoutSessionDto(
  session: PublicCheckoutSession,
): PublicCheckoutSessionDto {
  return PublicCheckoutSessionSchema.parse({
    ...toQuoteTotals(session),
    status: session.status,
    merchantDisplayName: session.merchant_display_name,
    amountMinor: session.amount_minor.toString(),
    currency: session.currency,
    locale: session.locale,
    recurring:
      session.recurring === null
        ? null
        : {
            billingInterval: session.recurring.billing_interval,
            intervalCount: session.recurring.interval_count,
          },
    lineItems: session.line_items.map(toCheckoutLineItemDto),
    expiresAt: session.expires_at.toISOString(),
    completedAt: session.completed_at?.toISOString() ?? null,
  });
}

export function toCheckoutOriginDto(checkoutOrigin: CheckoutOrigin): CheckoutOriginDto {
  return CheckoutOriginSchema.parse({
    id: checkoutOrigin.id,
    merchantId: checkoutOrigin.merchant_id,
    origin: checkoutOrigin.origin,
    active: checkoutOrigin.active,
    createdAt: checkoutOrigin.created_at.toISOString(),
    updatedAt: checkoutOrigin.updated_at.toISOString(),
  });
}
