import { TaxRateError } from "@software/db";
import { AppError } from "@software/shared";

export function throwTaxRateError(error: unknown): never {
  if (error instanceof TaxRateError) {
    switch (error.code) {
      case "invalid_tax_configuration":
        throw new AppError("validation_error", error.message);
      case "merchant_not_found":
        throw new AppError("not_found", "Merchant not found.");

      case "tax_rate_not_found":
        throw new AppError("not_found", "Tax rate not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot configure tax rates in this mode.");

      case "tax_rate_inactive":
      case "vat_status_unknown":
      case "vat_not_registered":
        throw new AppError("conflict", error.message);
    }
  }

  throw error;
}
