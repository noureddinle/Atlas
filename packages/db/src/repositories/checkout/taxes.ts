import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { assertBillingAmount, billingScope, billingUuid } from "../shared/billing.js";
import { calculateLineTax } from "../tax-rates/calculation.js";
import { resolveTaxConfiguration, type TaxConfigurationInput } from "../tax-rates/configuration.js";
import { TaxRateError } from "../tax-rates/errors.js";
import { lockTaxRateForBilling } from "../tax-rates/queries.js";
import type { TaxRate } from "../tax-rates/types.js";
import type { CheckoutLineItemInput, CheckoutLineTax, CheckoutScope } from "./types.js";
import { assertLineItems } from "./validation.js";

/** Server-side quote used by checkout creation. Call inside the merchant's transaction. */
export async function calculateCheckoutQuote(
  trx: Transaction<Database>,
  input: CheckoutScope &
    TaxConfigurationInput & {
      amount_minor: bigint;
      line_items?: readonly CheckoutLineItemInput[];
    },
) {
  const scope = billingScope(input);
  const sourceItems = input.line_items ?? [];
  const subtotal = assertLineItems(sourceItems);
  const config = await resolveTaxConfiguration(
    trx,
    scope,
    input,
    undefined,
    sourceItems.some((item) => item.tax_rate_id !== undefined),
  );
  const rates = config.tax_calculation === "rates";
  if (rates && sourceItems.length === 0) throw new TaxRateError("invalid_tax_configuration");
  const merchant = rates ? await lockMerchantById(trx, scope.merchant_id) : undefined;
  if (rates && !merchant) throw new TaxRateError("merchant_not_found");

  const ids = sourceItems.map((item) =>
    item.tax_rate_id === undefined
      ? config.default_tax_rate_id
      : item.tax_rate_id === null
        ? null
        : billingUuid(item.tax_rate_id),
  );
  const catalogue = new Map<string, TaxRate>();
  for (const id of [...new Set(ids.filter((id): id is string => id !== null))].sort()) {
    if (merchant?.vat_status !== "registered") throw new TaxRateError("vat_not_registered");
    const rate = await lockTaxRateForBilling(trx, { ...scope, tax_rate_id: id });
    if (!rate) throw new TaxRateError("tax_rate_not_found");
    if (!rate.active) throw new TaxRateError("tax_rate_inactive");
    catalogue.set(id, rate);
  }
  let taxMinor = 0n;
  let inclusiveTaxMinor = 0n;
  const items = sourceItems.map((item, index) => {
    const id = ids[index] ?? null;
    const rate = id === null ? undefined : catalogue.get(id);
    let tax: CheckoutLineTax | null = null;
    if (rate) {
      const percentage = rate.percentage.replace(/(\.\d{2})0+$/, "$1");
      const amounts = calculateLineTax({
        line_amount_minor: item.unit_amount_minor * BigInt(item.quantity),
        percentage,
        inclusive: rate.inclusive,
      });
      taxMinor += amounts.tax_minor;
      inclusiveTaxMinor += amounts.inclusive_tax_minor;
      tax = {
        tax_rate_id: rate.id,
        display_name: rate.display_name,
        country: rate.country,
        percentage,
        inclusive: rate.inclusive,
        taxable_amount_minor: amounts.taxable_amount_minor,
        amount_minor: amounts.tax_minor,
      };
    }
    return {
      ...item,
      tax_rate_override: item.tax_rate_id !== undefined,
      tax_rate_id: item.tax_rate_id == null ? null : billingUuid(item.tax_rate_id),
      tax,
    };
  });
  const amount =
    sourceItems.length === 0 ? input.amount_minor : subtotal + taxMinor - inclusiveTaxMinor;
  assertBillingAmount(amount, "Checkout total");
  return {
    fields: {
      ...config,
      issuer_vat_status: rates ? (merchant?.vat_status ?? null) : null,
      subtotal_minor: sourceItems.length === 0 ? amount : subtotal,
      discount_minor: 0n,
      tax_minor: taxMinor,
      inclusive_tax_minor: inclusiveTaxMinor,
      amount_minor: amount,
    },
    items,
  };
}
