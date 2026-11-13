import { CreateSubscriptionBodySchema, UpdateSubscriptionBodySchema } from "@software/contract";
import { describe, expect, it } from "vitest";
import {
  assertSubscriptionTaxAvailable,
  toSubscriptionUpdateFields,
} from "../../../src/modules/subscriptions/input.js";

const id = "10101010-1010-4010-8010-101010101010";

describe("subscription request adapters", () => {
  it("preserves supplied metadata and only clears it when an empty object was supplied", () => {
    const metadata = { reference: "keep-this", amountMinor: "9007199254740993" };
    expect(toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ metadata }))).toEqual({
      metadata,
    });
    expect(
      toSubscriptionUpdateFields(UpdateSubscriptionBodySchema.parse({ metadata: {} })),
    ).toEqual({ metadata: {} });
    expect(() => toSubscriptionUpdateFields({})).toThrow(
      expect.objectContaining({ code: "validation_error" }),
    );
  });

  it("rejects unimplemented tax-only and mixed updates without discarding metadata", () => {
    for (const taxSettings of [
      { taxCalculation: "rates" },
      { defaultTaxRateId: id },
      { defaultTaxRateId: null },
    ]) {
      const body = UpdateSubscriptionBodySchema.parse(taxSettings);
      expect(() => toSubscriptionUpdateFields(body)).toThrow(
        expect.objectContaining({ code: "service_unavailable" }),
      );
      expect(() =>
        toSubscriptionUpdateFields({ ...body, metadata: { reference: "keep-this" } }),
      ).toThrow(expect.objectContaining({ code: "service_unavailable" }));
    }
  });

  it("keeps manual subscription creation available while refusing unimplemented rate settings", () => {
    const manual = CreateSubscriptionBodySchema.parse({
      customerId: id,
      priceId: id,
      currency: "MAD",
      taxCalculation: "manual",
    });
    expect(() => assertSubscriptionTaxAvailable(manual)).not.toThrow();
    const calculated = CreateSubscriptionBodySchema.parse({ ...manual, taxCalculation: "rates" });
    expect(() => assertSubscriptionTaxAvailable(calculated)).toThrow(
      expect.objectContaining({ code: "service_unavailable" }),
    );
  });
});
