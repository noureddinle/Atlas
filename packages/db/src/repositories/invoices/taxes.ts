import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findMerchantById } from "../merchants/queries.js";
import { findMerchantTaxSettings } from "../merchants/tax-settings.js";
import { assertBillingAmount, billingUuid, MAX_BILLING_AMOUNT } from "../shared/billing.js";
import { calculateLineTax } from "../tax-rates/calculation.js";
import { taxRateColumns } from "../tax-rates/columns.js";
import type { TaxRate } from "../tax-rates/types.js";
import { InvoiceError } from "./errors.js";
import type { PreparedInvoiceItem } from "./items.js";
import type { Invoice, InvoiceDraftFields, InvoiceItemTax, InvoiceScope } from "./types.js";

type TaxSnapshotValues = Pick<
  InvoiceItemTax,
  | "tax_rate_id"
  | "display_name"
  | "country"
  | "percentage"
  | "inclusive"
  | "taxable_amount_minor"
  | "amount_minor"
>;

export interface CalculatedInvoiceItem extends PreparedInvoiceItem {
  discount_minor: bigint;
  tax: TaxSnapshotValues | null;
}

export interface InvoiceTaxPlan {
  fields: Pick<
    Invoice,
    | "tax_calculation"
    | "default_tax_rate_id"
    | "issuer_vat_status"
    | "subtotal_minor"
    | "discount_minor"
    | "tax_minor"
    | "inclusive_tax_minor"
  >;
  items: CalculatedInvoiceItem[];
}

/** Proportional allocation; largest remainders win, ties follow line order. */
export function allocateInvoiceDiscount(amounts: readonly bigint[], discount: bigint): bigint[] {
  assertBillingAmount(discount, "Invoice discount");
  for (const amount of amounts) assertBillingAmount(amount, "Invoice line amount");
  const subtotal = amounts.reduce((sum, amount) => sum + amount, 0n);
  if (subtotal > MAX_BILLING_AMOUNT || discount > subtotal) {
    throw new InvoiceError("invalid_totals");
  }
  if (subtotal === 0n) return amounts.map(() => 0n);
  const shares = amounts.map((amount) => (amount * discount) / subtotal);
  let remaining = discount - shares.reduce((sum, share) => sum + share, 0n);
  const remainders = amounts
    .map((amount, index) => ({
      index,
      remainder: (amount * discount) % subtotal,
    }))
    .sort((a, b) =>
      a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
    );
  for (const { index } of remainders) {
    if (remaining === 0n) break;
    shares[index] = (shares[index] ?? 0n) + 1n;
    remaining -= 1n;
  }
  return shares;
}

/** Caller holds the merchant and, for existing drafts, the invoice lock. */
export async function buildInvoiceTaxPlan(
  trx: Transaction<Database>,
  scope: InvoiceScope,
  items: readonly PreparedInvoiceItem[],
  input: InvoiceDraftFields,
  current?: Invoice,
): Promise<InvoiceTaxPlan> {
  const selection =
    input.default_tax_rate_id !== undefined || items.some((item) => item.tax_rate_override);
  const rates =
    current?.tax_calculation === "rates" || input.tax_calculation === "rates" || selection;
  if ((input.tax_calculation === "manual" && rates) || (rates && input.tax_minor !== undefined)) {
    throw new InvoiceError("invalid_tax_configuration");
  }
  const amounts = items.map((item) => item.unit_amount_minor * BigInt(item.quantity));
  const subtotal = amounts.reduce((sum, amount) => sum + amount, 0n);
  const discount = input.discount_minor ?? current?.discount_minor ?? 0n;
  assertBillingAmount(discount, "Invoice discount");
  if (subtotal > MAX_BILLING_AMOUNT || discount > subtotal) {
    throw new InvoiceError("invalid_totals");
  }

  if (!rates) {
    const tax = input.tax_minor ?? current?.tax_minor ?? 0n;
    assertBillingAmount(tax, "Invoice tax");
    if (subtotal - discount + tax > MAX_BILLING_AMOUNT) throw new InvoiceError("invalid_totals");
    return {
      fields: {
        tax_calculation: "manual",
        default_tax_rate_id: null,
        issuer_vat_status: null,
        subtotal_minor: subtotal,
        discount_minor: discount,
        tax_minor: tax,
        inclusive_tax_minor: 0n,
      },
      items: items.map((item) => ({ ...item, discount_minor: 0n, tax: null })),
    };
  }

  const merchant = await findMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new InvoiceError("merchant_not_found");
  if (merchant.vat_status === "unknown") throw new InvoiceError("vat_status_unknown");
  const defaultRateId =
    input.default_tax_rate_id !== undefined
      ? input.default_tax_rate_id === null
        ? null
        : billingUuid(input.default_tax_rate_id)
      : current?.tax_calculation === "rates"
        ? current.default_tax_rate_id
        : ((await findMerchantTaxSettings(trx, scope))?.default_tax_rate_id ?? null);
  const ids = [
    ...new Set([
      ...(defaultRateId === null ? [] : [defaultRateId]),
      ...items.flatMap((item) =>
        item.tax_rate_override && item.tax_rate_id !== null ? [item.tax_rate_id] : [],
      ),
    ]),
  ].sort();
  if (ids.length !== 0 && merchant.vat_status !== "registered") {
    throw new InvoiceError("vat_not_registered");
  }
  const selectedRates =
    ids.length === 0
      ? []
      : await trx
          .selectFrom("tax_rates")
          .select(taxRateColumns)
          .where("merchant_id", "=", scope.merchant_id)
          .where("mode", "=", scope.mode)
          .where("id", "in", ids)
          .orderBy("id", "asc")
          .forShare()
          .execute();
  if (selectedRates.length !== ids.length || selectedRates.some((rate) => !rate.active)) {
    throw new InvoiceError("tax_rate_not_eligible");
  }
  const catalogue = new Map<string, TaxRate>(selectedRates.map((rate) => [rate.id, rate]));
  const discounts = allocateInvoiceDiscount(amounts, discount);
  let totalTax = 0n;
  let inclusiveTax = 0n;
  const calculated = items.map((item, index): CalculatedInvoiceItem => {
    const rateId = item.tax_rate_override ? item.tax_rate_id : defaultRateId;
    const lineDiscount = discounts[index] ?? 0n;
    if (rateId === null) return { ...item, discount_minor: lineDiscount, tax: null };
    const rate = catalogue.get(rateId);
    if (!rate) throw new InvoiceError("tax_rate_not_eligible");
    // PostgreSQL NUMERIC may retain trailing zeros beyond the allowed precision.
    const percentage = rate.percentage.replace(/(\.\d{2})0+$/, "$1");
    const result = calculateLineTax({
      line_amount_minor: amounts[index] ?? 0n,
      discount_minor: lineDiscount,
      percentage,
      inclusive: rate.inclusive,
    });
    totalTax += result.tax_minor;
    inclusiveTax += result.inclusive_tax_minor;
    return {
      ...item,
      discount_minor: lineDiscount,
      tax: {
        tax_rate_id: rate.id,
        display_name: rate.display_name,
        country: rate.country,
        percentage,
        inclusive: rate.inclusive,
        taxable_amount_minor: result.taxable_amount_minor,
        amount_minor: result.tax_minor,
      },
    };
  });
  if (subtotal - discount + totalTax - inclusiveTax > MAX_BILLING_AMOUNT) {
    throw new InvoiceError("invalid_totals");
  }
  return {
    fields: {
      tax_calculation: "rates",
      default_tax_rate_id: defaultRateId,
      issuer_vat_status: merchant.vat_status,
      subtotal_minor: subtotal,
      discount_minor: discount,
      tax_minor: totalTax,
      inclusive_tax_minor: inclusiveTax,
    },
    items: calculated,
  };
}
