import { TaxRatePercentageSchema } from "@software/contract";
import { assertBillingAmount } from "../shared/billing.js";

export interface CalculateLineTaxInput {
  line_amount_minor: bigint;
  discount_minor?: bigint;
  percentage: string;
  inclusive: boolean;
}

export interface CalculatedLineTax {
  taxable_amount_minor: bigint;
  tax_minor: bigint;
  inclusive_tax_minor: bigint;
  total_minor: bigint;
}

export function calculateLineTax(
  input: CalculateLineTaxInput,
): CalculatedLineTax {
  const discount = input.discount_minor ?? 0n;

  assertBillingAmount(input.line_amount_minor, "Line amount");
  assertBillingAmount(discount, "Line discount");

  if (discount > input.line_amount_minor) {
    throw new RangeError("Line discount must not exceed its amount");
  }

  if (typeof input.inclusive !== "boolean") {
    throw new RangeError("Tax inclusion must be a boolean");
  }

  const percentage = TaxRatePercentageSchema.safeParse(input.percentage);

  if (!percentage.success) {
    throw new RangeError(
      "Tax percentage must be a decimal string from 0 to 100 with at most 2 decimal places",
    );
  }

  const [whole = "0", fraction = ""] = percentage.data.split(".");
  const basisPoints =
    BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));

  const discountedAmount = input.line_amount_minor - discount;
  const denominator = input.inclusive
    ? 10000n + basisPoints
    : 10000n;

  const tax =
    (2n * discountedAmount * basisPoints + denominator) /
    (2n * denominator);

  const inclusiveTax = input.inclusive ? tax : 0n;
  const total = discountedAmount + tax - inclusiveTax;

  assertBillingAmount(total, "Line total");

  return {
    taxable_amount_minor: discountedAmount - inclusiveTax,
    tax_minor: tax,
    inclusive_tax_minor: inclusiveTax,
    total_minor: total,
  };
}