import type { TaxCalculation } from "@software/contract";
import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findMerchantTaxSettings } from "../merchants/tax-settings.js";
import { type BillingScope, billingScope, billingUuid } from "../shared/billing.js";
import { TaxRateError } from "./errors.js";
import { lockTaxRateForBilling } from "./queries.js";

export interface TaxConfigurationInput {
  tax_calculation?: TaxCalculation;
  default_tax_rate_id?: string | null;
}

export interface StoredTaxConfiguration {
  tax_calculation: string;
  default_tax_rate_id: string | null;
}

/** Resolve defaults once, while holding the merchant lock before any document/rate locks. */
export async function resolveTaxConfiguration(
  trx: Transaction<Database>,
  inputScope: BillingScope,
  input: TaxConfigurationInput,
  current?: StoredTaxConfiguration,
  hasLineSelections = false,
): Promise<StoredTaxConfiguration> {
  const scope = billingScope(inputScope);
  if (input.tax_calculation !== undefined && !["manual", "rates"].includes(input.tax_calculation))
    throw new TaxRateError("invalid_tax_configuration");
  const selected = input.default_tax_rate_id !== undefined || hasLineSelections;
  if (input.tax_calculation === "manual" && (selected || current?.tax_calculation === "rates"))
    throw new TaxRateError("invalid_tax_configuration");
  const rates =
    input.tax_calculation === "rates" || selected || current?.tax_calculation === "rates";
  if (!rates) return { tax_calculation: "manual", default_tax_rate_id: null };

  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new TaxRateError("merchant_not_found");
  if (merchant.vat_status === "unknown") throw new TaxRateError("vat_status_unknown");
  const defaultId =
    input.default_tax_rate_id !== undefined
      ? input.default_tax_rate_id === null
        ? null
        : billingUuid(input.default_tax_rate_id)
      : current?.tax_calculation === "rates"
        ? current.default_tax_rate_id
        : ((await findMerchantTaxSettings(trx, scope))?.default_tax_rate_id ?? null);
  if (defaultId !== null) {
    if (merchant.vat_status !== "registered") throw new TaxRateError("vat_not_registered");
    const rate = await lockTaxRateForBilling(trx, { ...scope, tax_rate_id: defaultId });
    if (!rate) throw new TaxRateError("tax_rate_not_found");
    if (!rate.active) throw new TaxRateError("tax_rate_inactive");
  }
  return { tax_calculation: "rates", default_tax_rate_id: defaultId };
}
