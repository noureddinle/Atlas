import { type CheckoutOrigin as CheckoutOriginDto, CheckoutOriginSchema } from "@software/contract";
import type { CheckoutOrigin } from "@software/db";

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
