import { randomBytes, randomUUID } from "node:crypto";
import { LocalKeyProvider, sha256 } from "@atlas/crypto";
import {
  createDatabase,
  createInvoice,
  createTaxRate,
  type DatabaseTransaction,
  finalizeInvoice,
  findUserById,
  updateMerchantTaxSettings,
  updateTaxRate,
  voidInvoice,
} from "@atlas/db";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { createCheckoutService } from "../../../src/modules/checkout/service.js";
import { createApiCrypto } from "../../../src/modules/crypto/index.js";
import { createInvoicesService } from "../../../src/modules/invoices/index.js";
import { createPaymentLinksService } from "../../../src/modules/payment-links/service.js";
import { createSubscriptionsService } from "../../../src/modules/subscriptions/service.js";

describe.skipIf(!process.env.DATABASE_URL)("checkout VAT services PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  const crypto = createApiCrypto({
    apiKeyPepper: Buffer.alloc(32, 1),
    blindIndexKey: Buffer.alloc(32, 2),
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 3) },
      currentKeyId: "test",
    }),
  });
  afterAll(() => db.destroy());

  it("creates invoice-bound checkout from frozen totals with scoped, encrypted idempotent replay", async () =>
    fixture(async ({ trx, checkout, context, walletId, customerId, rateId }) => {
      const scope = { merchant_id: context.merchant?.merchantId ?? "", mode: "test" as const };
      const actor = { kind: "system", name: "api" } as const;
      const draft = await createInvoice(trx, {
        ...scope,
        actor,
        id: randomUUID(),
        customer_id: customerId,
        currency: "MAD",
        number: "INV-CHECKOUT",
        billing_details_encrypted: "synthetic-snapshot",
        tax_calculation: "rates",
        default_tax_rate_id: rateId,
        items: [{ description: "Service", quantity: 1, unit_amount_minor: 100n }],
      });
      await finalizeInvoice(trx, {
        ...scope,
        actor,
        invoice_id: draft.id,
        issuer_tax_profile: {
          identifiantFiscal: "IF-TEST",
          vatStatus: "registered",
          vatExemptionReason: null,
          vatExemptionReference: null,
        },
      });
      await updateTaxRate(trx, { ...scope, actor, tax_rate_id: rateId, active: false });
      const body = {
        invoiceId: draft.id,
        walletId,
        successUrl: "https://shop.example/ok",
        cancelUrl: "https://shop.example/cancel",
      };
      const key = randomUUID();
      const created = await checkout.create(context, body, key);
      expect(created.checkoutSession).toMatchObject({
        invoiceId: draft.id,
        customerId,
        amountMinor: "120",
        taxMinor: "0",
        taxCalculation: "manual",
      });
      expect(await checkout.create(context, body, key)).toEqual(created);
      const rows = await trx
        .selectFrom("checkout_sessions")
        .select("id")
        .where("invoice_id", "=", draft.id)
        .execute();
      expect(rows).toHaveLength(1);
      await expect(
        checkout.create(context, { ...body, invoiceId: randomUUID() }, randomUUID()),
      ).rejects.toMatchObject({ code: "not_found" });
      await expect(
        checkout.create(
          { ...context, merchant: { merchantId: scope.merchant_id, mode: "live", role: "owner" } },
          body,
          randomUUID(),
        ),
      ).rejects.toMatchObject({ code: "not_found" });
      await voidInvoice(trx, { ...scope, actor, invoice_id: draft.id });
      await expect(checkout.create(context, body, randomUUID())).rejects.toMatchObject({
        code: "conflict",
      });
      expect(await checkout.create(context, body, key)).toEqual(created);
      await trx
        .updateTable("merchant_members")
        .set({ role: "viewer" })
        .where("merchant_id", "=", scope.merchant_id)
        .execute();
      await expect(checkout.create(context, body, key)).rejects.toMatchObject({
        code: "forbidden",
      });
    }));

  async function fixture(
    work: (input: {
      trx: DatabaseTransaction;
      context: AuthContext;
      rateId: string;
      walletId: string;
      customerId: string;
      priceId: string;
      checkout: ReturnType<typeof createCheckoutService>;
      links: ReturnType<typeof createPaymentLinksService>;
      subscriptions: ReturnType<typeof createSubscriptionsService>;
    }) => Promise<void>,
  ) {
    const trx = await db.startTransaction().execute();
    let sequence = 0;
    const serviceDb = new Proxy(trx, {
      get(target, property) {
        if (property === "transaction")
          return () => ({
            execute: async (execute: (transaction: DatabaseTransaction) => Promise<unknown>) => {
              const name = `service_${++sequence}`;
              const point = await trx.savepoint(name).execute();
              try {
                const result = await execute(point);
                await sql.raw("SET CONSTRAINTS ALL IMMEDIATE").execute(point);
                await sql.raw("SET CONSTRAINTS ALL DEFERRED").execute(point);
                await point.releaseSavepoint(name).execute();
                return result;
              } catch (error) {
                await point.rollbackToSavepoint(name).execute();
                await point.releaseSavepoint(name).execute();
                throw error;
              }
            },
          });
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    try {
      const scope = { merchant_id: randomUUID(), mode: "test" as const };
      const userId = randomUUID();
      await trx
        .insertInto("merchants")
        .values({
          id: scope.merchant_id,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Registered merchant",
          display_name: "Merchant",
          ae_number: "AE-TEST",
          vat_status: "registered",
          identifiant_fiscal: "IF-TEST",
        })
        .execute();
      await trx
        .insertInto("users")
        .values({
          id: userId,
          email: `${userId}@example.invalid`,
          password_hash: "synthetic",
          full_name: "Owner",
          email_verified_at: new Date(),
        })
        .execute();
      await trx
        .insertInto("merchant_members")
        .values({ merchant_id: scope.merchant_id, user_id: userId, role: "owner" })
        .execute();
      const user = await findUserById(trx, userId);
      if (!user) throw new Error("Missing fixture owner");
      const now = new Date();
      const context: AuthContext = {
        principal: {
          kind: "session",
          user,
          session: {
            id: randomUUID(),
            user_id: userId,
            created_at: now,
            last_seen_at: now,
            revoked_at: null,
            idle_expires_at: new Date(now.getTime() + 3600000),
            expires_at: new Date(now.getTime() + 3600000),
          },
        },
        merchant: { merchantId: scope.merchant_id, mode: "test", role: "owner" },
      };
      const provider = await trx
        .insertInto("payment_providers")
        .values({
          code: `vat_api_${randomBytes(4).toString("hex")}`,
          name: "Synthetic",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const wallet = await trx
        .insertInto("wallets")
        .values({ ...scope, tier: "level_1", payment_provider_id: provider.id })
        .returning("id")
        .executeTakeFirstOrThrow();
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
      const rate = await createTaxRate(trx, {
        ...scope,
        actor: { kind: "user", id: userId },
        display_name: "TVA",
        percentage: "20",
        inclusive: false,
      });
      await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: rate.id });
      const checkout = createCheckoutService({
        db: serviceDb,
        crypto,
        responseEncryption: crypto.fieldEncryptor,
        publicCheckoutBaseUrl: "https://checkout.example/c/",
        getAllowedRedirectOrigins: async () => ["https://shop.example"],
        resolvePaymentLinkReturnUrls: async () => ({
          successUrl: "https://shop.example/ok",
          cancelUrl: "https://shop.example/cancel",
        }),
      });
      const links = createPaymentLinksService({
        db: serviceDb,
        publicPaymentLinkBaseUrl: "https://pay.example/l/",
        openCheckout: checkout.openPaymentLink,
      });
      await work({
        trx,
        context,
        rateId: rate.id,
        walletId: wallet.id,
        customerId: customer.id,
        priceId: price.id,
        checkout,
        links,
        subscriptions: createSubscriptionsService({
          db: serviceDb,
          listInvoices: createInvoicesService({ db: serviceDb, crypto }).list,
        }),
      });
    } finally {
      await trx.rollback().execute();
    }
  }

  it("opens and replays a fixed-price link with calculated VAT and frozen public totals", async () =>
    fixture(async ({ trx, links, checkout, context, rateId }) => {
      const link = (
        await links.create(
          context,
          { title: "Service", amountMinor: "100", currency: "MAD", taxCalculation: "rates" },
          randomUUID(),
        )
      ).paymentLink;
      expect(link).toMatchObject({ taxCalculation: "rates", defaultTaxRateId: rateId });
      const key = randomUUID();
      const opened = await links.openCheckout(link.slug, {}, key);
      const token = new URL(opened.url).pathname.split("/").at(-1) ?? "";
      const principal = await checkout.authenticate(token);
      const publicView = await checkout.publicGet({ principal }, token);
      expect(publicView.checkoutSession).toMatchObject({
        amountMinor: "120",
        subtotalMinor: "100",
        taxMinor: "20",
        inclusiveTaxMinor: "0",
        lineItems: [{ tax: { taxRateId: rateId, percentage: "20", amountMinor: "20" } }],
      });
      expect(publicView.checkoutSession).not.toHaveProperty("merchantId");
      const stored = await trx
        .selectFrom("checkout_sessions")
        .select(["amount_minor", "public_token"])
        .where("public_token", "=", sha256(token))
        .executeTakeFirstOrThrow();
      expect(stored.amount_minor).toBe(120n);
      await updateTaxRate(trx, {
        merchant_id: context.merchant?.merchantId ?? "",
        mode: "test",
        actor: { kind: "system", name: "api" },
        tax_rate_id: rateId,
        active: false,
      });
      expect(await links.openCheckout(link.slug, {}, key)).toEqual(opened);
      expect(await checkout.publicGet({ principal }, token)).toEqual(publicView);
      await expect(links.openCheckout(link.slug, {}, randomUUID())).rejects.toMatchObject({
        code: "conflict",
      });
      await expect(
        links.openCheckout(link.slug, { amountMinor: "99" }, randomUUID()),
      ).rejects.toMatchObject({ code: "validation_error" });
    }));

  it("persists tax-only link/subscription updates without dropping explicit null or metadata", async () =>
    fixture(async ({ links, subscriptions, context, customerId, priceId, rateId }) => {
      const link = (
        await links.create(
          context,
          { title: "Variable", amountMinor: null, currency: "MAD" },
          randomUUID(),
        )
      ).paymentLink;
      const updated = await links.update(
        context,
        link.id,
        { taxCalculation: "rates", defaultTaxRateId: null },
        randomUUID(),
      );
      expect(updated.paymentLink).toMatchObject({
        taxCalculation: "rates",
        defaultTaxRateId: null,
        title: "Variable",
        active: true,
      });
      const sub = (
        await subscriptions.create(
          context,
          {
            customerId,
            priceId,
            currency: "MAD",
            taxCalculation: "rates",
            metadata: { reference: "keep" },
          },
          randomUUID(),
        )
      ).subscription;
      expect(sub).toMatchObject({ taxCalculation: "rates", defaultTaxRateId: rateId });
      const key = randomUUID();
      const result = await subscriptions.update(context, sub.id, { defaultTaxRateId: null }, key);
      expect(result.subscription).toMatchObject({
        taxCalculation: "rates",
        defaultTaxRateId: null,
        metadata: { reference: "keep" },
      });
      expect(await subscriptions.update(context, sub.id, { defaultTaxRateId: null }, key)).toEqual(
        result,
      );
      await expect(
        subscriptions.update(context, sub.id, { defaultTaxRateId: rateId }, key),
      ).rejects.toMatchObject({ code: "idempotency_conflict" });
    }));
});
