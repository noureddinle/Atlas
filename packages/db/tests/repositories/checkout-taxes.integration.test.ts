import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseTransaction } from "../../src/client/index.js";
import {
  calculateCheckoutQuote,
  createCheckoutSession,
  findPublicCheckoutSessionByTokenHash,
  prepareCheckoutPayment,
} from "../../src/repositories/checkout/index.js";
import { createSubscriptionInvoice } from "../../src/repositories/invoices/index.js";
import { updateMerchantTaxSettings } from "../../src/repositories/merchants/tax-settings.js";
import {
  createPaymentLink,
  renamePaymentLink,
  updatePaymentLinkTaxSettings,
} from "../../src/repositories/payment-links/index.js";
import { createPayment } from "../../src/repositories/payments/index.js";
import { provisionPaymentProviderReceivableAccount } from "../../src/repositories/receivable-accounts/index.js";
import {
  createSubscription,
  updateSubscription,
} from "../../src/repositories/subscriptions/index.js";
import { createTaxRate, updateTaxRate } from "../../src/repositories/tax-rates/index.js";
import { provisionWallet } from "../../src/repositories/wallets/index.js";

const actor = { kind: "system", name: "api" } as const;
const start = new Date("2026-11-01T00:00:00Z");
const end = new Date("2026-12-01T00:00:00Z");

describe.skipIf(!process.env.DATABASE_URL)("checkout and recurring VAT PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());
  async function run(work: (trx: DatabaseTransaction) => Promise<void>) {
    const trx = await db.startTransaction().execute();
    try {
      await work(trx);
      await sql.raw("SET CONSTRAINTS ALL IMMEDIATE").execute(trx);
    } finally {
      await trx.rollback().execute();
    }
  }
  async function seed(trx: DatabaseTransaction) {
    const scope = { merchant_id: randomUUID(), mode: "test" as const };
    await trx
      .insertInto("merchants")
      .values({
        id: scope.merchant_id,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "VAT fixture",
        display_name: "VAT fixture",
        ae_number: "AE-TEST",
        vat_status: "registered",
        identifiant_fiscal: "IF-TEST",
      })
      .execute();
    const provider = await trx
      .insertInto("payment_providers")
      .values({
        code: `vat_${randomBytes(5).toString("hex")}`,
        name: "Synthetic provider",
        active: true,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx
      .insertInto("merchant_payment_provider_accounts")
      .values({
        ...scope,
        payment_provider_id: provider.id,
        external_merchant_id: "EXT-TEST",
        active: true,
      })
      .execute();
    await trx
      .insertInto("merchant_verifications")
      .values({
        ...scope,
        payment_provider_id: provider.id,
        method: "provider_kyc",
        provider_reference: randomUUID(),
        status: "verified",
        level: "level_1",
      })
      .execute();
    const provisioned = await provisionWallet(trx, {
      ...scope,
      payment_provider_id: provider.id,
      currency: "MAD",
    });
    if (!provisioned) throw new Error("Missing fixture wallet");
    await provisionPaymentProviderReceivableAccount(trx, {
      payment_provider_id: provider.id,
      mode: "test",
      currency: "MAD",
      actor,
    });
    const exclusive = await createTaxRate(trx, {
      ...scope,
      actor,
      display_name: "TVA",
      percentage: "20",
      inclusive: false,
    });
    const inclusive = await createTaxRate(trx, {
      ...scope,
      actor,
      display_name: "TVA incluse",
      percentage: "20",
      inclusive: true,
    });
    const zero = await createTaxRate(trx, {
      ...scope,
      actor,
      display_name: "TVA zero",
      percentage: "0",
      inclusive: false,
    });
    await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: exclusive.id });
    const create = {
      ...scope,
      actor,
      wallet_id: provisioned.wallet.id,
      public_token_hash: randomBytes(32).toString("hex"),
      currency: "MAD" as const,
    };
    return { scope, exclusive, inclusive, zero, create };
  }
  async function subscription(
    trx: DatabaseTransaction,
    scope: { merchant_id: string; mode: "test" },
  ) {
    const customer = await trx
      .insertInto("customers")
      .values(scope)
      .returning("id")
      .executeTakeFirstOrThrow();
    const product = await trx
      .insertInto("products")
      .values({ ...scope, name: "Service" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const price = await trx
      .insertInto("product_prices")
      .values({
        ...scope,
        product_id: product.id,
        currency: "MAD",
        unit_amount_minor: 100n,
        pricing_type: "recurring",
        billing_interval: "month",
        interval_count: 1,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return createSubscription(trx, {
      ...scope,
      actor,
      customer_id: customer.id,
      price_id: price.id,
      currency: "MAD",
      billing_anchor_at: start,
      current_period_start: start,
      current_period_end: end,
      next_invoice_at: start,
      tax_calculation: "rates",
      metadata: { reference: "preserve" },
    });
  }

  it("freezes mixed exclusive/inclusive, explicit opt-out, zero tax and public-safe snapshots", async () =>
    run(async (trx) => {
      const { create, inclusive, zero, exclusive } = await seed(trx);
      const session = await createCheckoutSession(trx, {
        ...create,
        amount_minor: 341n,
        tax_calculation: "rates",
        line_items: [
          { name: "Exclusive", quantity: 1, unit_amount_minor: 100n },
          { name: "Inclusive", quantity: 1, unit_amount_minor: 120n, tax_rate_id: inclusive.id },
          { name: "Untaxed", quantity: 1, unit_amount_minor: 100n, tax_rate_id: null },
          { name: "Zero", quantity: 1, unit_amount_minor: 1n, tax_rate_id: zero.id },
        ],
      });
      expect(session).toMatchObject({
        subtotal_minor: 321n,
        tax_minor: 40n,
        inclusive_tax_minor: 20n,
        amount_minor: 341n,
        default_tax_rate_id: exclusive.id,
      });
      expect(session.line_items.map((item) => item.tax?.amount_minor ?? null)).toEqual([
        20n,
        20n,
        null,
        0n,
      ]);
      await updateTaxRate(trx, {
        ...create,
        tax_rate_id: exclusive.id,
        display_name: "Renamed",
        active: false,
      });
      const view = await findPublicCheckoutSessionByTokenHash(trx, create.public_token_hash);
      expect(view?.line_items[0]?.tax?.display_name).toBe("TVA");
      expect(view?.line_items[0]).not.toHaveProperty("merchant_id");
      expect(view?.line_items[0]).not.toHaveProperty("id");
      await expect(
        createCheckoutSession(trx, {
          ...create,
          public_token_hash: randomBytes(32).toString("hex"),
          amount_minor: 120n,
          tax_calculation: "rates",
          line_items: [{ name: "New", quantity: 1, unit_amount_minor: 100n }],
        }),
      ).rejects.toMatchObject({ code: "tax_rate_inactive" });
    }));

  it("charges a fixed link's saved tax-inclusive quote after its rate is archived", async () =>
    run(async (trx) => {
      const { create, scope, exclusive } = await seed(trx);
      const link = await createPaymentLink(trx, {
        ...scope,
        actor,
        slug: randomBytes(20).toString("hex"),
        title: "Service",
        amount_minor: 100n,
        currency: "MAD",
        tax_calculation: "rates",
      });
      const quoteInput = {
        ...scope,
        amount_minor: 100n,
        tax_calculation: "rates" as const,
        default_tax_rate_id: link.default_tax_rate_id,
        line_items: [{ name: link.title, quantity: 1, unit_amount_minor: 100n }],
      };
      const quote = await calculateCheckoutQuote(trx, quoteInput);
      const session = await createCheckoutSession(trx, {
        ...create,
        ...quoteInput,
        payment_link_id: link.id,
        amount_minor: quote.fields.amount_minor,
      });
      await updateTaxRate(trx, { ...scope, actor, tax_rate_id: exclusive.id, active: false });
      const payment = await prepareCheckoutPayment(trx, {
        ...scope,
        actor,
        checkout_session_id: session.id,
        public_token_hash: create.public_token_hash,
        idempotency_key: randomUUID(),
      });
      expect(payment.payment.amount_minor).toBe(120n);
      expect(payment.payment.status).toBe("pending");
      expect(payment.session.amount_minor).toBe(120n);
      await expect(
        createPayment(trx, {
          ...create,
          payment_link_id: link.id,
          amount_minor: 100n,
          idempotency_key: randomUUID(),
        }),
      ).rejects.toMatchObject({ code: "payment_link_not_eligible" });
    }));

  it("copies link and subscription defaults once and preserves metadata when tax settings change", async () =>
    run(async (trx) => {
      const { scope, exclusive, inclusive } = await seed(trx);
      const link = await createPaymentLink(trx, {
        ...scope,
        actor,
        slug: randomBytes(20).toString("hex"),
        title: "Service",
        amount_minor: null,
        currency: "MAD",
        tax_calculation: "rates",
      });
      const sub = await subscription(trx, scope);
      await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: inclusive.id });
      const draft = await createSubscriptionInvoice(trx, {
        ...scope,
        actor,
        id: randomUUID(),
        subscription_id: sub.id,
        expected_period_start: start,
        description: "Renewal",
      });
      expect(draft).toMatchObject({
        tax_calculation: "rates",
        default_tax_rate_id: exclusive.id,
        tax_minor: 20n,
        total_minor: 120n,
      });
      expect(
        await updateSubscription(trx, {
          ...scope,
          actor,
          subscription_id: sub.id,
          default_tax_rate_id: null,
        }),
      ).toMatchObject({
        default_tax_rate_id: null,
        tax_calculation: "rates",
        metadata: { reference: "preserve" },
      });
      expect(
        await updatePaymentLinkTaxSettings(trx, {
          ...scope,
          actor,
          payment_link_id: link.id,
          default_tax_rate_id: null,
        }),
      ).toMatchObject({ default_tax_rate_id: null, tax_calculation: "rates" });
      await updateTaxRate(trx, { ...scope, actor, tax_rate_id: exclusive.id, active: false });
      expect(
        await renamePaymentLink(trx, {
          ...scope,
          actor,
          payment_link_id: link.id,
          title: "New name",
        }),
      ).toMatchObject({ title: "New name" });
    }));

  it("rejects manual downgrades, mismatched totals and cross-mode rates", async () =>
    run(async (trx) => {
      const { scope, create } = await seed(trx);
      const sub = await subscription(trx, scope);
      await expect(
        updateSubscription(trx, {
          ...scope,
          actor,
          subscription_id: sub.id,
          tax_calculation: "manual",
        }),
      ).rejects.toMatchObject({ code: "invalid_tax_configuration" });
      await expect(
        createCheckoutSession(trx, {
          ...create,
          amount_minor: 100n,
          tax_calculation: "rates",
          line_items: [{ name: "Taxed", quantity: 1, unit_amount_minor: 100n }],
        }),
      ).rejects.toMatchObject({ code: "quote_amount_mismatch" });
      const live = await createTaxRate(trx, {
        ...scope,
        mode: "live",
        actor,
        display_name: "Live",
        percentage: "20",
        inclusive: false,
      });
      await expect(
        createCheckoutSession(trx, {
          ...create,
          amount_minor: 120n,
          default_tax_rate_id: live.id,
          line_items: [{ name: "Taxed", quantity: 1, unit_amount_minor: 100n }],
        }),
      ).rejects.toMatchObject({ code: "tax_rate_not_found" });
    }));

  it("rounds half up per line and preserves amount-only manual checkout", async () =>
    run(async (trx) => {
      const { create, scope } = await seed(trx);
      const half = await createTaxRate(trx, {
        ...scope,
        actor,
        display_name: "Half",
        percentage: "50",
        inclusive: false,
      });
      const session = await createCheckoutSession(trx, {
        ...create,
        amount_minor: 4n,
        default_tax_rate_id: half.id,
        line_items: [
          { name: "First", quantity: 1, unit_amount_minor: 1n },
          { name: "Second", quantity: 1, unit_amount_minor: 1n },
        ],
      });
      expect(session.tax_minor).toBe(2n);
      expect(
        await createCheckoutSession(trx, {
          ...create,
          public_token_hash: randomBytes(32).toString("hex"),
          amount_minor: 9007199254740993n,
        }),
      ).toMatchObject({
        tax_calculation: "manual",
        subtotal_minor: 9007199254740993n,
        tax_minor: 0n,
      });
    }));

  it("requires a configured VAT profile and creates no tax snapshots for exempt merchants", async () =>
    run(async (trx) => {
      const { create, scope, exclusive } = await seed(trx);
      await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: null });
      await trx
        .updateTable("merchants")
        .set({ vat_status: "unknown", identifiant_fiscal: null })
        .where("id", "=", scope.merchant_id)
        .execute();
      const input = {
        ...create,
        tax_calculation: "rates" as const,
        amount_minor: 100n,
        line_items: [{ name: "Service", quantity: 1, unit_amount_minor: 100n }],
      };
      await expect(createCheckoutSession(trx, input)).rejects.toMatchObject({
        code: "vat_status_unknown",
      });
      await trx
        .updateTable("merchants")
        .set({ vat_status: "exempt", vat_exemption_reason: "TVA non applicable" })
        .where("id", "=", scope.merchant_id)
        .execute();
      const session = await createCheckoutSession(trx, input);
      expect(session).toMatchObject({
        issuer_vat_status: "exempt",
        tax_minor: 0n,
        default_tax_rate_id: null,
      });
      expect(session.line_items[0]?.tax).toBeNull();
      await expect(
        createCheckoutSession(trx, { ...input, default_tax_rate_id: exclusive.id }),
      ).rejects.toMatchObject({ code: "vat_not_registered" });
    }));
});
