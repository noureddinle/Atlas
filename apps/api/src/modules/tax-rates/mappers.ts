import type { TaxRate as TaxRateDto } from "@software/contract";
import { TaxRateSchema } from "@software/contract";
import type { TaxRate } from "@software/db";

export function toTaxRateDto(rate: TaxRate): TaxRateDto {
  return TaxRateSchema.parse({
    id: rate.id,
    merchantId: rate.merchant_id,
    mode: rate.mode,
    displayName: rate.display_name,
    description: rate.description,
    percentage: rate.percentage.replace(/(\.\d{2})0+$/, "$1"),
    inclusive: rate.inclusive,
    country: rate.country,
    active: rate.active,
    createdAt: rate.created_at.toISOString(),
    updatedAt: rate.updated_at.toISOString(),
  });
}