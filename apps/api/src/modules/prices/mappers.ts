import type { Price as PriceDto } from "@software/contract";
import { PriceSchema } from "@software/contract";
import type { Price } from "@software/db";

export function toPriceDto(price: Price): PriceDto {
  return PriceSchema.parse({
    id: price.id,
    productId: price.product_id,
    planId: price.plan_id,
    merchantId: price.merchant_id,
    mode: price.mode,
    currency: price.currency,
    unitAmountMinor: price.unit_amount_minor.toString(),
    pricingType: price.pricing_type,
    billingInterval: price.billing_interval,
    intervalCount: price.interval_count,
    active: price.active,
    metadata: price.metadata,
    createdAt: price.created_at.toISOString(),
    updatedAt: price.updated_at.toISOString(),
  });
}