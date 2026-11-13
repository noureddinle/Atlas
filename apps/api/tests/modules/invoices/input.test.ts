import { CreateInvoiceBodySchema, UpdateInvoiceDraftBodySchema } from "@software/contract";
import { describe, expect, it } from "vitest";
import { toInvoiceDraftFields, toInvoiceItemInputs } from "../../../src/modules/invoices/input.js";

const id = "10101010-1010-4010-8010-101010101010";

describe("invoice request adapters", () => {
  it("accepts manual creation and draft updates while preserving exact amounts and explicit nulls", () => {
    const create = CreateInvoiceBodySchema.parse({
      customerId: id,
      currency: "MAD",
      taxCalculation: "manual",
      taxMinor: "9007199254740993",
      discountMinor: "1",
      number: null,
      dueAt: null,
      period: null,
      metadata: { reference: "invoice" },
    });
    expect(toInvoiceDraftFields(create)).toEqual({
      tax_calculation: "manual",
      tax_minor: 9007199254740993n,
      discount_minor: 1n,
      number: null,
      due_at: null,
      period: null,
      metadata: { reference: "invoice" },
    });
    expect(toInvoiceDraftFields(UpdateInvoiceDraftBodySchema.parse({ metadata: {} }))).toEqual({
      metadata: {},
    });
    expect(
      toInvoiceItemInputs([
        { description: "Item", quantity: 1, unitAmountMinor: "9007199254740993" },
      ]),
    ).toEqual([
      { price_id: null, description: "Item", quantity: 1, unit_amount_minor: 9007199254740993n },
    ]);
  });

  it("preserves calculated document settings and explicit default opt-out", () => {
    for (const taxSettings of [
      { taxCalculation: "rates" },
      { defaultTaxRateId: id },
      { defaultTaxRateId: null },
    ]) {
      const body = CreateInvoiceBodySchema.parse({
        customerId: id,
        currency: "MAD",
        ...taxSettings,
      });
      expect(toInvoiceDraftFields(body)).toEqual(
        "taxCalculation" in taxSettings
          ? { tax_calculation: "rates" }
          : { default_tax_rate_id: taxSettings.defaultTaxRateId },
      );
    }
  });

  it("preserves line overrides, including explicit opt-out", () => {
    for (const taxRateId of [id, null]) {
      expect(
        toInvoiceItemInputs([
          { description: "Item", quantity: 1, unitAmountMinor: "100", taxRateId },
        ]),
      ).toEqual([
        {
          description: "Item",
          quantity: 1,
          unit_amount_minor: 100n,
          price_id: null,
          tax_rate_id: taxRateId,
        },
      ]);
    }
  });
});
