import {
  type MerchantCheckoutOrigin as MerchantCheckoutOriginDto,
  MerchantCheckoutOriginSchema,
} from "@software/contract";
import type { MerchantCheckoutOrigin } from "@software/db";

export function toMerchantCheckoutOriginDto(
  checkoutOrigin: MerchantCheckoutOrigin,
): MerchantCheckoutOriginDto {
  return MerchantCheckoutOriginSchema.parse({
    id: checkoutOrigin.id,
    merchantId: checkoutOrigin.merchant_id,
    mode: checkoutOrigin.mode,
    origin: checkoutOrigin.origin,
    active: checkoutOrigin.active,
    createdAt: checkoutOrigin.created_at.toISOString(),
    updatedAt: checkoutOrigin.updated_at.toISOString(),
  });
}