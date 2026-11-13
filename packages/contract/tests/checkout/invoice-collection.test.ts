import { describe, expect, it } from "vitest";
import { CreateCheckoutSessionBodySchema } from "../../src/checkout/requests.js";

const id = "00000000-0000-4000-8000-000000000001";
const body = {
  invoiceId: id,
  walletId: id,
  successUrl: "https://shop.example/ok",
  cancelUrl: "https://shop.example/cancel",
};
describe("invoice-backed checkout contract", () => {
  it("accepts the existing checkout route with only invoice reference and routing options", () => {
    expect(
      CreateCheckoutSessionBodySchema.parse({ ...body, locale: "fr", expiresInSeconds: 300 }),
    ).toEqual({ ...body, locale: "fr", expiresInSeconds: 300 });
  });
  it.each([
    { amountMinor: "1" },
    { currency: "MAD" },
    { customerId: id },
    { taxCalculation: "manual" },
    { defaultTaxRateId: null },
    { lineItems: [{ name: "Override", quantity: 1, unitAmountMinor: "1" }] },
  ])("rejects client overrides of invoice financial/customer terms: %j", (override) => {
    expect(CreateCheckoutSessionBodySchema.safeParse({ ...body, ...override }).success).toBe(false);
  });
  it("preserves standalone manual checkout and rejects ambiguous mixed input", () => {
    const { invoiceId: _invoice, ...common } = body;
    expect(
      CreateCheckoutSessionBodySchema.safeParse({ ...common, amountMinor: "120", currency: "MAD" })
        .success,
    ).toBe(true);
    expect(
      CreateCheckoutSessionBodySchema.safeParse({ ...body, amountMinor: "120", currency: "MAD" })
        .success,
    ).toBe(false);
  });
});
