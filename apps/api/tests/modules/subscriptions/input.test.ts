import { UpdateSubscriptionBodySchema } from "@software/contract";
import { describe, expect, it } from "vitest";
import { toSubscriptionUpdateFields } from "../../../src/modules/subscriptions/input.js";
import { toTaxConfigurationInput } from "../../../src/modules/tax-rates/input.js";

const id = "10101010-1010-4010-8010-101010101010";
describe("subscription request adapters", () => {
  it("only replaces metadata when supplied", () => {
    const metadata = { reference: "keep-this", amountMinor: "9007199254740993" };
    expect(toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ metadata }))).toEqual({
      metadata,
    });
    expect(
      toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ metadata: {} })),
    ).toEqual({ metadata: {} });
    expect(UpdateSubscriptionBodySchema.safeParse({}).success).toBe(false);
  });
  it("preserves omitted defaults and explicit null without resetting metadata", () => {
    expect(
      toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ taxCalculation: "rates" })),
    ).toEqual({ tax_calculation: "rates" });
    expect(
      toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ defaultTaxRateId: null })),
    ).toEqual({ default_tax_rate_id: null });
    expect(
      toSubscriptionUpdateFields(
        UpdateSubscriptionBodySchema.parse({
          defaultTaxRateId: id,
          metadata: { reference: "keep-this" },
        }),
      ),
    ).toEqual({ default_tax_rate_id: id, metadata: { reference: "keep-this" } });
  });
  it("keeps legacy requests unconfigured and normalizes selected rate IDs", () => {
    expect(toTaxConfigurationInput({})).toEqual({});
    expect(toTaxConfigurationInput({ taxCalculation: "manual" })).toEqual({
      tax_calculation: "manual",
    });
    expect(toTaxConfigurationInput({ defaultTaxRateId: id.toUpperCase() })).toEqual({
      default_tax_rate_id: id,
    });
  });
});
