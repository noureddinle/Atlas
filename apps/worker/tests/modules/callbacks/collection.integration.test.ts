import { randomBytes, randomUUID } from "node:crypto";
import {
  cancelCheckoutSession,
  createCheckoutSession,
  createDatabase,
  createSubscription,
  createSubscriptionInvoice,
  createTaxRate,
  type DatabaseTransaction,
  finalizeInvoice,
  findCheckoutSessionById,
  findInvoiceById,
  findSubscriptionById,
  getInvoiceBalance,
  listInvoicePayments,
  type Payment,
  type PaymentProviderCallbackPayload,
  prepareCheckoutPayment,
  provisionPaymentProviderReceivableAccount,
  provisionWallet,
  updateTaxRate,
  voidInvoice,
} from "@atlas/db";
import { afterAll, describe, expect, it } from "vitest";
import { appendCallbackEvents } from "../../../src/modules/callbacks/events.js";
import { processPaymentCallback } from "../../../src/modules/callbacks/processing.js";

const actor = { kind: "system", name: "api" } as const;
const profile = {
  identifiantFiscal: "IF-TEST",
  vatStatus: "registered",
  vatExemptionReason: null,
  vatExemptionReference: null,
} as const;

describe.skipIf(!process.env.DATABASE_URL)(
  "invoice collection through checkout and callback PostgreSQL",
  () => {
    const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
    afterAll(() => db.destroy());
    async function run(work: (trx: DatabaseTransaction) => Promise<void>) {
      const trx = await db.startTransaction().execute();
      try {
        await work(trx);
      } finally {
        await trx.rollback().execute();
      }
    }
    async function seed(trx: DatabaseTransaction) {
      const scope = { merchant_id: randomUUID() };
      await trx
        .insertInto("merchants")
        .values({
          id: scope.merchant_id,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Invoice merchant",
          display_name: "Shop",
          ae_number: "AE-TEST",
          vat_status: "registered",
          identifiant_fiscal: "IF-TEST",
        })
        .execute();
      const provider = await trx
        .insertInto("payment_providers")
        .values({
          code: `collection_${randomBytes(5).toString("hex")}`,
          name: "Synthetic",
          active: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("provider_accounts")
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
      const wallet = await provisionWallet(trx, {
        ...scope,
        payment_provider_id: provider.id,
        currency: "MAD",
      });
      if (!wallet) throw new Error("Missing wallet");
      await provisionPaymentProviderReceivableAccount(trx, {
        payment_provider_id: provider.id,
        currency: "MAD",
        actor,
      });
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
          unit_amount_minor: 1000n,
          currency: "MAD",
          pricing_type: "recurring",
          billing_interval: "month",
          interval_count: 1,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const rate = await createTaxRate(trx, {
        ...scope,
        actor,
        display_name: "TVA",
        percentage: "20",
        inclusive: false,
      });
      const start = new Date("2026-11-01T00:00:00Z"),
        end = new Date("2026-12-01T00:00:00Z");
      const subscription = await createSubscription(trx, {
        ...scope,
        actor,
        customer_id: customer.id,
        price_id: price.id,
        currency: "MAD",
        tax_calculation: "rates",
        default_tax_rate_id: rate.id,
        billing_anchor_at: start,
        current_period_start: start,
        current_period_end: end,
        next_invoice_at: start,
      });
      const draft = await createSubscriptionInvoice(trx, {
        ...scope,
        actor,
        id: randomUUID(),
        subscription_id: subscription.id,
        expected_period_start: start,
        description: "Subscription",
        number: "INV-COLLECT",
        billing_details_encrypted: "synthetic-test-snapshot",
      });
      const target = { ...scope, invoice_id: draft.id };
      const invoice = await finalizeInvoice(trx, { ...target, actor, issuer_tax_profile: profile });
      const create = {
        ...scope,
        actor,
        invoice_id: invoice.id,
        wallet_id: wallet.wallet.id,
        public_token_hash: randomBytes(32).toString("hex"),
      };
      return { scope, invoice, target, subscription, rate, create };
    }
    function callback(
      payment: Payment,
      status: "succeeded" | "failed" | "canceled" = "succeeded",
      succeededAt: Date | null = null,
    ): PaymentProviderCallbackPayload {
      const fields = {
        version: 1 as const,
        dedupeKey: `${payment.id}:${status}`,
        orderRef: payment.order_ref,
        amountMinor: payment.amount_minor.toString(),
        currency: "MAD",
        providerTransactionReference: `txn-${payment.id}`,
      };
      return {
        id: 1n,
        payment_provider_id: payment.payment_provider_id,
        dedupe_key: fields.dedupeKey,
        payment_id: payment.id,
        signature_valid: true,
        body_sha256: "a".repeat(64),
        body_bytes: 100,
        received_at: new Date(),
        processed_at: null,
        process_error: null,
        attempts: 0,
        next_attempt_at: null,
        normalized_payload:
          status === "succeeded"
            ? { ...fields, status, succeededAt: succeededAt?.toISOString() ?? null }
            : { ...fields, status },
      };
    }
    async function prepare(
      trx: DatabaseTransaction,
      fixture: Awaited<ReturnType<typeof seed>>,
      sessionId: string,
      hash = fixture.create.public_token_hash,
      key = randomUUID(),
    ) {
      return prepareCheckoutPayment(trx, {
        ...fixture.scope,
        actor,
        checkout_session_id: sessionId,
        public_token_hash: hash,
        idempotency_key: key,
      });
    }

    it("collects the frozen VAT total, settles once and activates only after the callback", async () =>
      run(async (trx) => {
        const fixture = await seed(trx);
        await updateTaxRate(trx, {
          ...fixture.scope,
          actor,
          tax_rate_id: fixture.rate.id,
          active: false,
        });
        const session = await createCheckoutSession(trx, fixture.create);
        expect(session).toMatchObject({
          invoice_id: fixture.invoice.id,
          customer_id: fixture.invoice.customer_id,
          currency: "MAD",
          amount_minor: 1200n,
          tax_calculation: "manual",
          tax_minor: 0n,
        });
        const dispatch = await prepare(trx, fixture, session.id);
        expect(dispatch.payment).toMatchObject({
          invoice_id: fixture.invoice.id,
          customer_id: fixture.invoice.customer_id,
          amount_minor: 1200n,
          status: "pending",
        });
        expect(
          await findSubscriptionById(trx, {
            ...fixture.scope,
            subscription_id: fixture.subscription.id,
          }),
        ).toMatchObject({ status: "pending" });
        const inbox = callback(dispatch.payment);
        const outcome = await processPaymentCallback(trx, inbox);
        expect(outcome.payment.succeeded_at).toEqual(inbox.received_at);
        expect(outcome.invoicePayment?.invoice.status).toBe("paid");
        expect(outcome.checkout?.session.status).toBe("complete");
        expect(await appendCallbackEvents(trx, outcome)).toMatchObject({
          eventsCreated: 4,
          paymentEvent: {
            merchant_id: fixture.scope.merchant_id,
            type: "payment.succeeded",
            source_occurred_at: null,
          },
        });
        expect(
          await findSubscriptionById(trx, {
            ...fixture.scope,
            subscription_id: fixture.subscription.id,
          }),
        ).toMatchObject({ status: "active" });
        expect(await getInvoiceBalance(trx, fixture.target)).toMatchObject({
          captured_minor: 1200n,
          remaining_minor: 0n,
        });
        const replay = await processPaymentCallback(trx, callback(dispatch.payment));
        expect(replay.invoicePayment?.replayed).toBe(true);
        expect(await appendCallbackEvents(trx, replay)).toEqual({
          eventsCreated: 0,
          paymentEvent: null,
        });
        expect((await listInvoicePayments(trx, fixture.target)).items).toHaveLength(1);
        await expect(
          createCheckoutSession(trx, {
            ...fixture.create,
            public_token_hash: randomBytes(32).toString("hex"),
          }),
        ).rejects.toMatchObject({ code: "invoice_not_payable" });
      }));

    it("stores the provider capture time on the outbox event", async () =>
      run(async (trx) => {
        const fixture = await seed(trx);
        const session = await createCheckoutSession(trx, fixture.create);
        const { payment } = await prepare(trx, fixture, session.id);
        const capturedAt = new Date();
        const inbox = {
          ...callback(payment, "succeeded", capturedAt),
          received_at: new Date(capturedAt.getTime() + 1_000),
        };

        const outcome = await processPaymentCallback(trx, inbox);
        expect(outcome.payment.succeeded_at).toEqual(capturedAt);
        expect(await appendCallbackEvents(trx, outcome)).toMatchObject({
          paymentEvent: { type: "payment.succeeded", source_occurred_at: capturedAt },
        });
      }));

    it("blocks a competing collection and void while the first payment may succeed", async () =>
      run(async (trx) => {
        const fixture = await seed(trx);
        const first = await createCheckoutSession(trx, fixture.create);
        const hash = randomBytes(32).toString("hex");
        const second = await createCheckoutSession(trx, {
          ...fixture.create,
          public_token_hash: hash,
        });
        const dispatched = await prepare(trx, fixture, first.id);
        await expect(prepare(trx, fixture, second.id, hash)).rejects.toMatchObject({
          code: "payment_in_progress",
        });
        await expect(voidInvoice(trx, { ...fixture.target, actor })).rejects.toMatchObject({
          code: "payment_in_progress",
        });
        await expect(
          cancelCheckoutSession(trx, { ...fixture.scope, actor, checkout_session_id: first.id }),
        ).rejects.toMatchObject({ code: "payment_in_progress" });
        expect(await findInvoiceById(trx, fixture.target)).toMatchObject({ status: "open" });
        expect((await prepare(trx, fixture, first.id)).payment.id).toBe(dispatched.payment.id);
        await processPaymentCallback(trx, callback(dispatched.payment, "failed"));
        const retry = await prepare(trx, fixture, second.id, hash);
        expect(retry.payment.id).not.toBe(dispatched.payment.id);
      }));

    it("rechecks stale quotes against the current remaining balance", async () =>
      run(async (trx) => {
        const fixture = await seed(trx);
        const old = await createCheckoutSession(trx, fixture.create);
        // Represent a pre-existing partial collection; new API checkouts use the whole balance.
        const hash = randomBytes(32).toString("hex");
        const partial = await trx
          .insertInto("checkout_sessions")
          .values({
            ...fixture.scope,
            invoice_id: fixture.invoice.id,
            customer_id: fixture.invoice.customer_id,
            wallet_id: fixture.create.wallet_id,
            public_token: hash,
            amount_minor: 200n,
            subtotal_minor: 200n,
            currency: "MAD",
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        const dispatched = await prepare(trx, fixture, partial.id, hash);
        await processPaymentCallback(trx, callback(dispatched.payment));
        expect(await getInvoiceBalance(trx, fixture.target)).toMatchObject({
          captured_minor: 200n,
          remaining_minor: 1000n,
        });
        await expect(prepare(trx, fixture, old.id)).rejects.toMatchObject({
          code: "collection_balance_changed",
        });
        const fresh = await createCheckoutSession(trx, {
          ...fixture.create,
          public_token_hash: randomBytes(32).toString("hex"),
        });
        expect(fresh.amount_minor).toBe(1000n);
        expect(
          await findCheckoutSessionById(trx, { ...fixture.scope, checkout_session_id: old.id }),
        ).toMatchObject({ amount_minor: 1200n });
      }));

    it("enforces the in-flight void guard for direct SQL writes", async () =>
      run(async (trx) => {
        const fixture = await seed(trx);
        const session = await createCheckoutSession(trx, fixture.create);
        await prepare(trx, fixture, session.id);
        await expect(
          trx
            .updateTable("invoices")
            .set({ status: "void" })
            .where("id", "=", fixture.invoice.id)
            .execute(),
        ).rejects.toMatchObject({
          code: "23514",
          constraint: "billing_invoice_payment_in_progress",
        });
      }));

    it.each(["competing", "amount", "customer"] as const)(
      "enforces %s collection guards for direct payment inserts",
      async (invalid) =>
        run(async (trx) => {
          const fixture = await seed(trx);
          const session = await createCheckoutSession(trx, fixture.create);
          const { payment } = await prepare(trx, fixture, session.id);
          await expect(
            trx
              .insertInto("payments")
              .values({
                ...fixture.scope,
                invoice_id: fixture.invoice.id,
                wallet_id: payment.wallet_id,
                customer_id: invalid === "customer" ? randomUUID() : payment.customer_id,
                payment_provider_id: payment.payment_provider_id,
                provider_account_id: payment.provider_account_id,
                amount_minor: invalid === "amount" ? 1201n : 1200n,
                currency: "MAD",
                order_ref: randomUUID(),
                idempotency_key: randomUUID(),
                request_hash: "b".repeat(64),
              })
              .execute(),
          ).rejects.toMatchObject({
            code: "23514",
            constraint:
              invalid === "competing"
                ? "billing_invoice_payment_in_progress"
                : invalid === "amount"
                  ? "billing_invoice_balance_changed"
                  : "billing_invoice_not_collectible",
          });
        }),
    );
  },
);
