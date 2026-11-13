import { describe, expect, it } from "vitest";
import { apiContracts, featureContracts } from "../../src/catalogue/index.js";
import { CreateCheckoutSessionBodySchema } from "../../src/checkout/requests.js";
import { UpdateMerchantProfileBodySchema } from "../../src/merchants/requests.js";
import { MerchantTaxProfileSchema } from "../../src/merchants/schemas.js";
import {
  CreatePaymentLinkBodySchema,
  UpdatePaymentLinkBodySchema,
} from "../../src/payment-links/requests.js";
import {
  CreateSubscriptionBodySchema,
  UpdateSubscriptionBodySchema,
} from "../../src/subscriptions/requests.js";
import {
  CreateTaxRateBodySchema,
  ListTaxRatesQuerySchema,
  UpdateTaxRateBodySchema,
} from "../../src/tax-rates/requests.js";
import { taxRatesContract } from "../../src/tax-rates/routes.js";
import { TaxConfigurationSchema, TaxRatePercentageSchema } from "../../src/tax-rates/schemas.js";
import { id } from "../support/fixtures.js";

describe("tax rate contracts", () => {
  it("keeps exact percentage strings within the two-decimal database precision", () => {
    for (const value of ["0", "0.01", "7.25", "20", "20.00", "99.99", "100.00"]) {
      expect(TaxRatePercentageSchema.parse(value)).toBe(value);
    }
    for (const value of [20, "-1", ".5", "01", "20.001", "100.01", "1e2", "20\n", " 20"]) {
      expect(TaxRatePercentageSchema.safeParse(value).success).toBe(false);
    }
  });

  it("allows archiving and clearing descriptions while rejecting immutable fields", () => {
    expect(UpdateTaxRateBodySchema.parse({ active: false })).toEqual({ active: false });
    expect(UpdateTaxRateBodySchema.parse({ description: null })).toEqual({ description: null });
    for (const value of [
      {},
      { active: undefined },
      { percentage: "21" },
      { country: "FR" },
      { inclusive: true },
    ]) {
      expect(UpdateTaxRateBodySchema.safeParse(value).success).toBe(false);
    }
    expect(
      CreateTaxRateBodySchema.safeParse({ displayName: "TVA", percentage: "20" }).success,
    ).toBe(false);
    expect(ListTaxRatesQuerySchema.safeParse({ active: false }).success).toBe(false);
    expect(ListTaxRatesQuerySchema.parse({ active: "false", limit: "25" })).toEqual({
      active: "false",
      limit: "25",
    });
  });

  it("includes tax routes in the public catalogue with scoped mutation policies", () => {
    expect(featureContracts["tax-rates"]).toBe(taxRatesContract);
    for (const route of Object.values(taxRatesContract)) expect(apiContracts).toContain(route);
    expect(taxRatesContract.list.config.access.roles).toContain("viewer");
    expect(taxRatesContract.update.config.access.roles).not.toContain("viewer");
    expect(
      taxRatesContract.create.schema.headers.safeParse({
        authorization: "Bearer synthetic-session",
      }).success,
    ).toBe(false);
  });

  it("keeps legacy response configuration optional without inventing a default", () => {
    expect(TaxConfigurationSchema.parse({})).toEqual({});
    expect(
      TaxConfigurationSchema.parse({ taxCalculation: "rates", defaultTaxRateId: null }),
    ).toEqual({ taxCalculation: "rates", defaultTaxRateId: null });
    expect(TaxConfigurationSchema.safeParse({ taxCalculation: "rates" }).success).toBe(false);
    expect(TaxConfigurationSchema.safeParse({ defaultTaxRateId: id }).success).toBe(false);
    expect(
      TaxConfigurationSchema.safeParse({ taxCalculation: "manual", defaultTaxRateId: id }).success,
    ).toBe(false);
  });
});

describe("merchant VAT profiles", () => {
  const unknown = {
    identifiantFiscal: null,
    vatStatus: "unknown",
    vatExemptionReason: null,
    vatExemptionReference: null,
  };

  it("updates fiscal fields together and preserves leading-zero identifiers", () => {
    const taxProfile = { ...unknown, vatStatus: "registered", identifiantFiscal: "00123456" };
    expect(UpdateMerchantProfileBodySchema.parse({ taxProfile })).toEqual({ taxProfile });
    expect(
      MerchantTaxProfileSchema.safeParse({ ...taxProfile, identifiantFiscal: null }).success,
    ).toBe(false);
    expect(
      UpdateMerchantProfileBodySchema.safeParse({ taxProfile: { vatStatus: "registered" } })
        .success,
    ).toBe(false);
    expect(UpdateMerchantProfileBodySchema.safeParse({ taxProfile: undefined }).success).toBe(
      false,
    );
  });

  it("requires an exemption reason and rejects stale exemption details on registration", () => {
    for (const vatStatus of ["exempt", "out_of_scope"]) {
      expect(MerchantTaxProfileSchema.safeParse({ ...unknown, vatStatus }).success).toBe(false);
      expect(
        MerchantTaxProfileSchema.safeParse({
          ...unknown,
          vatStatus,
          vatExemptionReason: "Synthetic legal reason",
        }).success,
      ).toBe(true);
    }
    expect(
      MerchantTaxProfileSchema.safeParse({
        ...unknown,
        vatStatus: "registered",
        identifiantFiscal: "00123456",
        vatExemptionReason: "stale reason",
      }).success,
    ).toBe(false);
  });
});

describe("tax configuration on checkout, links and subscriptions", () => {
  const checkout = {
    walletId: id,
    amountMinor: "12000",
    currency: "MAD",
    successUrl: "https://example.invalid/success",
    cancelUrl: "https://example.invalid/cancel",
  };

  it("requires line quotes for calculated checkout and keeps public payer inputs separate", () => {
    expect(CreateCheckoutSessionBodySchema.parse(checkout)).toEqual(checkout);
    expect(
      CreateCheckoutSessionBodySchema.safeParse({ ...checkout, taxCalculation: "rates" }).success,
    ).toBe(false);
    const calculated = {
      ...checkout,
      defaultTaxRateId: id,
      lineItems: [{ name: "Item", quantity: 1, unitAmountMinor: "10000", taxRateId: null }],
    };
    expect(CreateCheckoutSessionBodySchema.parse(calculated)).toEqual(calculated);
    expect(
      CreateCheckoutSessionBodySchema.safeParse({ ...calculated, taxCalculation: "manual" })
        .success,
    ).toBe(false);
  });

  it("accepts explicit opt-out and future-invoice tax updates without arbitrary tax amounts", () => {
    expect(
      CreatePaymentLinkBodySchema.safeParse({
        title: "Link",
        amountMinor: null,
        currency: "MAD",
        taxCalculation: "rates",
        defaultTaxRateId: null,
      }).success,
    ).toBe(true);
    expect(
      CreateSubscriptionBodySchema.safeParse({
        customerId: id,
        priceId: id,
        currency: "MAD",
        defaultTaxRateId: id,
      }).success,
    ).toBe(true);
    for (const schema of [UpdatePaymentLinkBodySchema, UpdateSubscriptionBodySchema]) {
      expect(schema.parse({ defaultTaxRateId: null })).toEqual({ defaultTaxRateId: null });
      expect(schema.safeParse({}).success).toBe(false);
      expect(schema.safeParse({ taxCalculation: "manual" }).success).toBe(false);
      expect(schema.safeParse({ taxMinor: "100" }).success).toBe(false);
    }
  });
});
