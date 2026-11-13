import {
  type CheckoutLineItem as CheckoutLineItemDto,
  CheckoutLineItemSchema,
  type CheckoutOrigin as CheckoutOriginDto,
  CheckoutOriginSchema,
  type CheckoutSession as CheckoutSessionDto,
  CheckoutSessionSchema,
  type PublicCheckoutSession as PublicCheckoutSessionDto,
  PublicCheckoutSessionSchema,
} from "@software/contract";
import type {
  CheckoutLineItem,
  CheckoutOrigin,
  CheckoutSession,
  PublicCheckoutSession,
} from "@software/db";

export function toCheckoutSessionDto(session: CheckoutSession): CheckoutSessionDto {
  return CheckoutSessionSchema.parse({
    id: session.id,
    merchantId: session.merchant_id,
    mode: session.mode,
    status: session.status,
    paymentId: session.payment_id,
    customerId: session.customer_id,
    paymentLinkId: session.payment_link_id,
    amountMinor: session.amount_minor.toString(),
    currency: session.currency,
    locale: session.locale,
    expiresAt: session.expires_at.toISOString(),
    completedAt: session.completed_at?.toISOString() ?? null,
    createdAt: session.created_at.toISOString(),
  });
}

function toCheckoutLineItemDto(
  item: Pick<CheckoutLineItem, "name" | "quantity" | "unit_amount_minor" | "image_url">,
): CheckoutLineItemDto {
  return CheckoutLineItemSchema.parse({
    name: item.name,
    quantity: item.quantity,
    unitAmountMinor: item.unit_amount_minor.toString(),
    imageUrl: item.image_url,
  });
}

export function toPublicCheckoutSessionDto(
  session: PublicCheckoutSession,
): PublicCheckoutSessionDto {
  return PublicCheckoutSessionSchema.parse({
    status: session.status,
    merchantDisplayName: session.merchant_display_name,
    amountMinor: session.amount_minor.toString(),
    currency: session.currency,
    locale: session.locale,
    lineItems: session.line_items.map(toCheckoutLineItemDto),
    expiresAt: session.expires_at.toISOString(),
    completedAt: session.completed_at?.toISOString() ?? null,
  });
}

export function toCheckoutOriginDto(checkoutOrigin: CheckoutOrigin): CheckoutOriginDto {
  return CheckoutOriginSchema.parse({
    id: checkoutOrigin.id,
    merchantId: checkoutOrigin.merchant_id,
    mode: checkoutOrigin.mode,
    origin: checkoutOrigin.origin,
    active: checkoutOrigin.active,
    createdAt: checkoutOrigin.created_at.toISOString(),
    updatedAt: checkoutOrigin.updated_at.toISOString(),
  });
}
