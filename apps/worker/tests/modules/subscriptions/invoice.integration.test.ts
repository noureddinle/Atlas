import { randomUUID } from "node:crypto";
import { FieldEncryptor, LocalKeyProvider } from "@atlas/crypto";
import {
  createDatabase,
  createSubscription,
  createSubscriptionInvoice,
  createTaxRate,
  findInvoicePrivateById,
  findSubscriptionById,
  listInvoiceItems,
  updateInvoiceDraft,
  updateMerchantProfile,
  updateSubscription,
} from "@atlas/db";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  decryptInvoiceBillingDetails,
  encryptInvoiceBillingDetails,
} from "../../../src/modules/subscriptions/encryption.js";
import { createSubscriptionInvoiceIssuer } from "../../../src/modules/subscriptions/invoice.js";

describe.skipIf(!process.env.DATABASE_URL)(
  "subscription calculated draft recovery PostgreSQL",
  () => {
    const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
    const encryption = new FieldEncryptor({
      keyProvider: new LocalKeyProvider({
        keys: { test: Buffer.alloc(32, 9) },
        currentKeyId: "test",
      }),
    });
    afterAll(() => db.destroy());

    it.each(["existing draft", "new invoice"])(
      "issues %s with trusted fiscal details and keeps the subscription pending until payment",
      async (scenario) => {
        const trx = await db.startTransaction().execute();
        try {
          const scope = { merchant_id: randomUUID() };
          const customerId = randomUUID();
          const productId = randomUUID();
          const priceId = randomUUID();
          const actor = { kind: "system", name: "scheduler" } as const;
          await trx
            .insertInto("merchants")
            .values({
              id: scope.merchant_id,
              type: "auto_entrepreneur",
              status: "approved",
              legal_name: "Registered issuer",
              display_name: "Issuer",
              ae_number: "AE-TEST",
              vat_status: "registered",
              identifiant_fiscal: "IF-ORIGINAL",
            })
            .execute();
          await trx
            .insertInto("customers")
            .values({ id: customerId, ...scope })
            .execute();
          await trx
            .insertInto("products")
            .values({ id: productId, ...scope, name: "Service" })
            .execute();
          await trx
            .insertInto("product_prices")
            .values({
              id: priceId,
              product_id: productId,
              ...scope,
              currency: "MAD",
              unit_amount_minor: 100n,
              pricing_type: "recurring",
              billing_interval: "month",
              interval_count: 1,
            })
            .execute();
          const start = new Date("2026-11-01T00:00:00Z");
          const end = new Date("2026-12-01T00:00:00Z");
          const subscription = await createSubscription(trx, {
            ...scope,
            actor,
            customer_id: customerId,
            price_id: priceId,
            currency: "MAD",
            billing_anchor_at: start,
            current_period_start: start,
            current_period_end: end,
            next_invoice_at: start,
            tax_calculation: "rates",
            default_tax_rate_id: null,
          });
          const rate = await createTaxRate(trx, {
            ...scope,
            actor,
            display_name: "TVA",
            percentage: "20",
            inclusive: false,
          });
          if (scenario === "existing draft") {
            const draft = await createSubscriptionInvoice(trx, {
              ...scope,
              actor,
              id: randomUUID(),
              subscription_id: subscription.id,
              expected_period_start: start,
              description: "Subscription",
              additional_items: [
                {
                  description: "Extra",
                  quantity: 1,
                  unit_amount_minor: 100n,
                  tax_rate_id: rate.id,
                },
              ],
            });
            const target = { ...scope, invoice_id: draft.id };
            await updateInvoiceDraft(trx, {
              ...target,
              actor,
              billing_details_encrypted: await encryptInvoiceBillingDetails(
                encryption,
                { ...target },
                {
                  issuer: { name: "Old name" },
                  recipient: { name: "Preserved recipient" },
                },
              ),
            });
          } else {
            await updateSubscription(trx, {
              ...scope,
              actor,
              subscription_id: subscription.id,
              default_tax_rate_id: rate.id,
            });
          }
          await updateMerchantProfile(trx, scope.merchant_id, {
            tax_profile: {
              identifiant_fiscal: "IF-AT-ISSUANCE",
              vat_status: "registered",
              vat_exemption_reason: null,
              vat_exemption_reference: null,
            },
          });
          const prepareInvoiceDetails = vi.fn(async () => ({
            description: "Subscription",
            discountMinor: 0n,
            taxMinor: 0n,
            dueAt: null,
            billingDetails: {
              issuer: { name: "Untrusted preparer" },
              recipient: { name: "Preserved recipient" },
            },
          }));
          const issuer = createSubscriptionInvoiceIssuer({ encryption, prepareInvoiceDetails });
          const result = await issuer.issueCurrentPeriod(trx, subscription);
          expect(result).toMatchObject({
            created: scenario === "new invoice",
            issued: true,
            invoice: {
              status: "open",
              number: "INV-000001",
              tax_calculation: "rates",
              tax_minor: 20n,
              total_minor: scenario === "existing draft" ? 220n : 120n,
            },
          });
          expect(prepareInvoiceDetails).toHaveBeenCalledTimes(
            scenario === "existing draft" ? 0 : 1,
          );
          const target = { ...scope, invoice_id: result.invoice.id };
          const issued = await findInvoicePrivateById(trx, target);
          if (!issued?.billing_details_encrypted) throw new Error("Missing issued fiscal snapshot");
          expect(
            await decryptInvoiceBillingDetails(
              encryption,
              { ...target },
              issued.billing_details_encrypted,
            ),
          ).toMatchObject({
            issuer: {
              name: "Registered issuer",
              taxId: "IF-AT-ISSUANCE",
              taxProfile: { vatStatus: "registered", identifiantFiscal: "IF-AT-ISSUANCE" },
            },
            recipient: { name: "Preserved recipient" },
          });
          expect(
            (await listInvoiceItems(trx, target)).map((item) => item.tax?.amount_minor ?? null),
          ).toEqual(scenario === "existing draft" ? [null, 20n] : [20n]);
          expect(
            await findSubscriptionById(trx, { ...scope, subscription_id: subscription.id }),
          ).toMatchObject({
            status: "pending",
            current_period_start: start,
            current_period_end: end,
          });
          expect(await issuer.issueCurrentPeriod(trx, subscription)).toMatchObject({
            created: false,
            issued: false,
          });
        } finally {
          await trx.rollback().execute();
        }
      },
    );
  },
);
