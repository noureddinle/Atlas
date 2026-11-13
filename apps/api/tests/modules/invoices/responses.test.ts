import { describe, expect, it } from "vitest";
import { InvoiceMutationResponseSchema } from "../../../src/modules/invoices/responses.js";
import { MerchantMutationResponseSchema } from "../../../src/modules/merchants/responses.js";

const id = "10101010-1010-4010-8010-101010101010";
const timestamp = "2026-11-01T00:00:00.000Z";
const invoice = {
  id,
  merchantId: id,
  mode: "test",
  customerId: id,
  currency: "MAD",
  number: "INV-1",
  status: "open",
  subtotalMinor: "100",
  discountMinor: "0",
  taxMinor: "20",
  totalMinor: "120",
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

describe("historical VAT mutation replay compatibility", () => {
  it("upgrades a pre-VAT invoice response without recalculating its frozen amounts", () => {
    expect(InvoiceMutationResponseSchema.parse({ invoice }).invoice).toEqual({
      ...invoice,
      taxCalculation: "manual",
      defaultTaxRateId: null,
      issuerVatStatus: null,
      inclusiveTaxMinor: "0",
    });
    expect(invoice).not.toHaveProperty("taxCalculation");
  });

  it("keeps full calculated responses and rejects incomplete new tax fields", () => {
    const calculated = {
      invoice: {
        ...invoice,
        taxCalculation: "rates",
        defaultTaxRateId: id,
        issuerVatStatus: "registered",
        inclusiveTaxMinor: "0",
      },
    };
    expect(InvoiceMutationResponseSchema.parse(calculated)).toEqual(calculated);
    expect(
      InvoiceMutationResponseSchema.safeParse({ invoice: { ...invoice, taxCalculation: "rates" } })
        .success,
    ).toBe(false);
    expect(
      InvoiceMutationResponseSchema.safeParse({ invoice: { ...invoice, inclusiveTaxMinor: "0" } })
        .success,
    ).toBe(false);
  });

  it("upgrades pre-VAT merchant replays to unknown without inferring exemption from merchant type", () => {
    const merchant = {
      id,
      type: "auto_entrepreneur",
      status: "approved",
      legalName: "Merchant",
      displayName: "Shop",
      ice: null,
      rcNumber: null,
      aeNumber: "AE-1",
      activity: null,
      city: null,
      logoUrl: null,
      approvedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    expect(MerchantMutationResponseSchema.parse({ merchant }).merchant).toEqual({
      ...merchant,
      identifiantFiscal: null,
      vatStatus: "unknown",
      vatExemptionReason: null,
      vatExemptionReference: null,
    });
    expect(
      MerchantMutationResponseSchema.safeParse({ merchant: { ...merchant, vatStatus: "exempt" } })
        .success,
    ).toBe(false);
  });
});
