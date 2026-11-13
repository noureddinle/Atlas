import { describe, expect, it } from "vitest";
import { allocateInvoiceDiscount } from "../../../src/repositories/invoices/taxes.js";
import {
  normalizeInvoiceDraftFields,
  normalizeInvoiceItems,
} from "../../../src/repositories/invoices/validation.js";
import { calculateLineTax } from "../../../src/repositories/tax-rates/calculation.js";

describe("invoice tax arithmetic", () => {
  it("allocates every centime proportionally, resolving ties by line order", () => {
    expect(allocateInvoiceDiscount([1n, 1n, 1n], 2n)).toEqual([1n, 1n, 0n]);
    expect(allocateInvoiceDiscount([100n, 120n, 100n, 1n], 3n)).toEqual([1n, 1n, 1n, 0n]);
    expect(allocateInvoiceDiscount([0n, 1n, 0n], 1n)).toEqual([0n, 1n, 0n]);
    expect(allocateInvoiceDiscount([], 0n)).toEqual([]);
    expect(() => allocateInvoiceDiscount([], 1n)).toThrow();
  });

  it("conserves large integer discounts and never allocates beyond a line", () => {
    const amounts = [9007199254740993n, 13n, 0n];
    const discount = 9007199254740999n;
    const allocated = allocateInvoiceDiscount(amounts, discount);
    expect(allocated.reduce((sum, value) => sum + value, 0n)).toBe(discount);
    allocated.forEach((value, index) => {
      expect(value <= (amounts[index] ?? 0n)).toBe(true);
    });
    expect(allocateInvoiceDiscount(amounts, 0n)).toEqual([0n, 0n, 0n]);
    expect(allocateInvoiceDiscount(amounts, 9007199254741006n)).toEqual(amounts);
  });

  it("rounds exclusive and inclusive half-centimes up after the line discount", () => {
    expect(
      calculateLineTax({
        line_amount_minor: 6n,
        discount_minor: 1n,
        percentage: "10",
        inclusive: false,
      }),
    ).toEqual({
      taxable_amount_minor: 5n,
      tax_minor: 1n,
      inclusive_tax_minor: 0n,
      total_minor: 6n,
    });
    expect(calculateLineTax({ line_amount_minor: 3n, percentage: "20", inclusive: true })).toEqual({
      taxable_amount_minor: 2n,
      tax_minor: 1n,
      inclusive_tax_minor: 1n,
      total_minor: 3n,
    });
  });

  it("preserves inheritance, explicit no-tax, canonical UUIDs, and exact money", () => {
    const id = "ABCDEFAB-1234-4234-8234-ABCDEFABCDEF";
    const line = { description: "Service", quantity: 1, unit_amount_minor: 9007199254740993n };
    expect(
      normalizeInvoiceItems([line, { ...line, tax_rate_id: null }, { ...line, tax_rate_id: id }]),
    ).toEqual([
      { ...line, price_id: null },
      { ...line, price_id: null, tax_rate_id: null },
      { ...line, price_id: null, tax_rate_id: id.toLowerCase() },
    ]);
    expect(
      normalizeInvoiceDraftFields({ tax_calculation: "rates", default_tax_rate_id: null }),
    ).toEqual({ tax_calculation: "rates", default_tax_rate_id: null });
    expect(() =>
      normalizeInvoiceDraftFields({ tax_calculation: "rates", tax_minor: 0n }),
    ).toThrow();
    expect(() =>
      normalizeInvoiceDraftFields({ tax_calculation: "manual", default_tax_rate_id: null }),
    ).toThrow();
  });
});
