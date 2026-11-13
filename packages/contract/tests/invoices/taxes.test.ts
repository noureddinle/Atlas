import { describe, expect, it } from "vitest";
import {
  CreateInvoiceBodySchema,
  ReplaceInvoiceItemsBodySchema,
  UpdateInvoiceDraftBodySchema,
} from "../../src/invoices/requests.js";
import {
  InvoiceBillingDetailsSchema,
  InvoiceDetailsSchema,
  InvoiceItemSchema,
  InvoiceSchema,
} from "../../src/invoices/schemas.js";
import { id, timestamp } from "../support/fixtures.js";

const profile = {
  identifiantFiscal: "00123456",
  vatStatus: "registered",
  vatExemptionReason: null,
  vatExemptionReference: null,
};
const invoice = {
  id,
  merchantId: id,
  mode: "test",
  customerId: id,
  currency: "MAD",
  number: "INV-1",
  status: "open",
  taxCalculation: "rates",
  defaultTaxRateId: id,
  issuerVatStatus: "registered",
  subtotalMinor: "10000",
  discountMinor: "0",
  taxMinor: "2000",
  inclusiveTaxMinor: "0",
  totalMinor: "12000",
  periodStart: null,
  periodEnd: null,
  dueAt: null,
  issuedAt: timestamp,
  paidAt: null,
  voidedAt: null,
  subscriptionId: null,
  subscriptionPriceId: null,
  subscriptionQuantity: null,
  metadata: {},
  createdAt: timestamp,
  updatedAt: timestamp,
};
const tax = {
  invoiceItemId: id,
  invoiceId: id,
  merchantId: id,
  mode: "test",
  currency: "MAD",
  taxRateId: id,
  displayName: "TVA",
  country: "MA",
  percentage: "20.00",
  inclusive: false,
  taxableAmountMinor: "10000",
  amountMinor: "2000",
  createdAt: timestamp,
};
const item = {
  id,
  invoiceId: id,
  merchantId: id,
  mode: "test",
  currency: "MAD",
  priceId: null,
  position: 1,
  description: "Item",
  quantity: 1,
  unitAmountMinor: "10000",
  lineAmountMinor: "10000",
  discountMinor: "0",
  taxRateOverride: true,
  taxRateId: id,
  tax,
  createdAt: timestamp,
};

describe("invoice tax inputs", () => {
  const line = { description: "Item", quantity: 1, unitAmountMinor: "10000" };
  const create = { customerId: id, currency: "MAD", items: [line] };

  it("preserves legacy manual requests and distinguishes inheritance from explicit opt-out", () => {
    const legacy = { ...create, taxMinor: "2000" };
    expect(CreateInvoiceBodySchema.parse(legacy)).toEqual(legacy);
    const selected = {
      ...create,
      taxCalculation: "rates",
      defaultTaxRateId: id,
      items: [{ ...line, taxRateId: null }],
    };
    expect(CreateInvoiceBodySchema.parse(selected)).toEqual(selected);
    expect(ReplaceInvoiceItemsBodySchema.parse({ items: [{ ...line, taxRateId: id }] })).toEqual({
      items: [{ ...line, taxRateId: id }],
    });
    expect(CreateInvoiceBodySchema.parse(create).items?.[0]).not.toHaveProperty("taxRateId");
  });

  it("rejects mixed manual amounts and tax selections, including zero and null", () => {
    for (const config of [
      { taxCalculation: "rates" },
      { defaultTaxRateId: id },
      { defaultTaxRateId: null },
      { items: [{ ...line, taxRateId: null }] },
    ]) {
      expect(
        CreateInvoiceBodySchema.safeParse({ ...create, ...config, taxMinor: "0" }).success,
      ).toBe(false);
    }
    expect(
      CreateInvoiceBodySchema.safeParse({
        ...create,
        taxCalculation: "manual",
        defaultTaxRateId: id,
      }).success,
    ).toBe(false);
    expect(UpdateInvoiceDraftBodySchema.safeParse({ taxCalculation: "manual" }).success).toBe(
      false,
    );
    expect(
      UpdateInvoiceDraftBodySchema.safeParse({ defaultTaxRateId: null, taxMinor: "0" }).success,
    ).toBe(false);
    expect(() =>
      CreateInvoiceBodySchema.safeParse({
        ...create,
        items: [{ ...line, quantity: 1.5, unitAmountMinor: "invalid" }],
      }),
    ).not.toThrow();
  });
});

describe("frozen issuer details", () => {
  const legacy = {
    issuer: { name: "Synthetic issuer", taxId: "legacy identifier" },
    recipient: { name: "Synthetic recipient" },
  };

  it("continues reading historical encrypted party snapshots", () => {
    expect(InvoiceBillingDetailsSchema.parse(legacy)).toEqual(legacy);
    const manual = {
      ...invoice,
      taxCalculation: "manual",
      defaultTaxRateId: null,
      issuerVatStatus: null,
      billingDetails: legacy,
    };
    expect(InvoiceDetailsSchema.safeParse(manual).success).toBe(true);
  });

  it("requires a matching complete issuer tax profile on issued calculated invoices", () => {
    const billingDetails = {
      ...legacy,
      issuer: { ...legacy.issuer, ice: "001234567890123", taxProfile: profile },
    };
    expect(InvoiceDetailsSchema.safeParse({ ...invoice, billingDetails }).success).toBe(true);
    expect(InvoiceDetailsSchema.safeParse({ ...invoice, billingDetails: legacy }).success).toBe(
      false,
    );
    expect(
      InvoiceDetailsSchema.safeParse({
        ...invoice,
        billingDetails: {
          ...billingDetails,
          issuer: {
            name: "Issuer",
            taxProfile: { ...profile, vatStatus: "exempt", vatExemptionReason: "Synthetic reason" },
          },
        },
      }).success,
    ).toBe(false);
    expect(InvoiceDetailsSchema.safeParse({ ...invoice, billingDetails: null }).success).toBe(
      false,
    );
  });
});

describe("invoice tax response integrity", () => {
  it("subtracts included VAT from the amount added to the quoted subtotal", () => {
    expect(InvoiceSchema.safeParse(invoice).success).toBe(true);
    const inclusive = {
      ...invoice,
      taxMinor: "1667",
      inclusiveTaxMinor: "1667",
      totalMinor: "10000",
    };
    expect(InvoiceSchema.safeParse(inclusive).success).toBe(true);
    expect(InvoiceSchema.safeParse({ ...inclusive, totalMinor: "11667" }).success).toBe(false);
    expect(InvoiceSchema.safeParse({ ...inclusive, inclusiveTaxMinor: "2000" }).success).toBe(
      false,
    );
  });

  it("checks snapshot ownership, tax selection, quantity and discount allocation", () => {
    expect(InvoiceItemSchema.safeParse(item).success).toBe(true);
    for (const changed of [
      { tax: null },
      { taxRateOverride: false },
      { quantity: 2 },
      { discountMinor: "10001" },
      { tax: { ...tax, mode: "live" } },
      { tax: { ...tax, invoiceId: "22222222-2222-4222-8222-222222222222" } },
    ]) {
      expect(InvoiceItemSchema.safeParse({ ...item, ...changed }).success).toBe(false);
    }
    expect(
      InvoiceItemSchema.safeParse({ ...item, taxRateOverride: false, taxRateId: null }).success,
    ).toBe(true);
    expect(InvoiceItemSchema.safeParse({ ...item, taxRateId: null, tax: null }).success).toBe(true);
  });

  it("uses exact half-up VAT, including fractional rates and a one-cent inclusive price", () => {
    expect(
      InvoiceItemSchema.safeParse({ ...item, tax: { ...tax, amountMinor: "1999" } }).success,
    ).toBe(false);
    expect(
      InvoiceItemSchema.safeParse({
        ...item,
        unitAmountMinor: "5000",
        lineAmountMinor: "5000",
        tax: { ...tax, percentage: "0.01", taxableAmountMinor: "5000", amountMinor: "1" },
      }).success,
    ).toBe(true);
    expect(
      InvoiceItemSchema.safeParse({
        ...item,
        unitAmountMinor: "1",
        lineAmountMinor: "1",
        tax: {
          ...tax,
          percentage: "100",
          inclusive: true,
          taxableAmountMinor: "0",
          amountMinor: "1",
        },
      }).success,
    ).toBe(true);
    expect(
      InvoiceItemSchema.safeParse({ ...item, tax: { ...tax, percentage: "0", amountMinor: "0" } })
        .success,
    ).toBe(true);
    expect(
      InvoiceItemSchema.safeParse({
        ...item,
        tax: { ...tax, inclusive: true, taxableAmountMinor: "8333", amountMinor: "1667" },
      }).success,
    ).toBe(true);
  });

  it("preserves BIGINT-sized inclusive amounts without floating-point conversion", () => {
    const max = "9223372036854775807";
    const amount = "4611686018427387904";
    expect(
      InvoiceItemSchema.safeParse({
        ...item,
        unitAmountMinor: max,
        lineAmountMinor: max,
        tax: {
          ...tax,
          percentage: "100",
          inclusive: true,
          taxableAmountMinor: "4611686018427387903",
          amountMinor: amount,
        },
      }).success,
    ).toBe(true);
    expect(
      InvoiceSchema.safeParse({
        ...invoice,
        subtotalMinor: max,
        taxMinor: amount,
        inclusiveTaxMinor: amount,
        totalMinor: max,
      }).success,
    ).toBe(true);
    expect(() =>
      InvoiceItemSchema.safeParse({ ...item, tax: { ...tax, percentage: "invalid" } }),
    ).not.toThrow();
  });
});
