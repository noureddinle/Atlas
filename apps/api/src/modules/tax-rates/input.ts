import type { TaxCalculation } from "@software/contract";
import type { TaxConfigurationInput } from "@software/db";

/** Preserve omission and explicit null through validation, hashing and persistence. */
export function toTaxConfigurationInput(input: {
  taxCalculation?: TaxCalculation | undefined;
  defaultTaxRateId?: string | null | undefined;
}): TaxConfigurationInput {
  return {
    ...(input.taxCalculation === undefined ? {} : { tax_calculation: input.taxCalculation }),
    ...(input.defaultTaxRateId === undefined
      ? {}
      : { default_tax_rate_id: input.defaultTaxRateId?.toLowerCase() ?? null }),
  };
}
