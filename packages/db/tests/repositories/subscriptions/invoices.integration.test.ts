import { randomUUID } from "node:crypto";
import { type ControlledTransaction, sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  type Database,
  type DatabaseTransaction,
} from "../../../src/client/index.js";
import {
  allocateInvoiceNumber,
  createInvoice,
  createSubscriptionInvoice,
  finalizeInvoice,
  findSubscriptionInvoice,
  voidInvoice,
} from "../../../src/repositories/invoices/index.js";
import {
  createSubscription,
  type Subscription,
} from "../../../src/repositories/subscriptions/index.js";

const actor = { kind: "system", name: "scheduler" } as const;
const start = new Date("2026-11-01T10:00:00.000Z");
const end = new Date("2026-12-01T10:00:00.000Z");

describe.skipIf(!process.env.DATABASE_URL)("subscription invoice PostgreSQL integration", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function inRollback(
    work: (trx: ControlledTransaction<Database>) => Promise<void>,
  ): Promise<void> {
    const trx = await db.startTransaction().execute();
    try {
      await work(trx);
      // Exercise deferred guards even though the fixture transaction never commits.
      await sql.raw("SET CONSTRAINTS ALL IMMEDIATE").execute(trx);
    } finally {
      await trx.rollback().execute();
    }
  }

  async function seed(trx: ControlledTransaction<Database>) {
    const merchantId = randomUUID();
    const customerId = randomUUID();
    const productId = randomUUID();
    const priceId = randomUUID();
    const scope = { merchant_id: merchantId, mode: "test" as const };

    await trx
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "auto_entrepreneur",
        status: "approved",
        legal_name: "Integration Merchant",
        display_name: "Integration Shop",
        ae_number: "AE-" + merchantId.slice(0, 8),
      })
      .execute();
    await trx
      .insertInto("customers")
      .values({
        id: customerId,
        ...scope,
        name_encrypted: "synthetic-customer-ciphertext",
      })
      .execute();
    await trx
      .insertInto("products")
      .values({
        id: productId,
        ...scope,
        name: "Monthly service",
      })
      .execute();
    await trx
      .insertInto("product_prices")
      .values({
        id: priceId,
        ...scope,
        product_id: productId,
        currency: "MAD",
        unit_amount_minor: 1000n,
        pricing_type: "recurring",
        billing_interval: "month",
        interval_count: 1,
      })
      .execute();

    const subscription = await createSubscription(trx, {
      ...scope,
      customer_id: customerId,
      price_id: priceId,
      currency: "MAD",
      billing_anchor_at: start,
      current_period_start: start,
      current_period_end: end,
      next_invoice_at: start,
      actor,
    });
    return { scope, subscription };
  }

  async function issue(trx: DatabaseTransaction, subscription: Subscription, discountMinor = 0n) {
    const scope = {
      merchant_id: subscription.merchant_id,
      mode: subscription.mode,
    };
    const draft = await createSubscriptionInvoice(trx, {
      ...scope,
      id: randomUUID(),
      subscription_id: subscription.id,
      expected_period_start: subscription.current_period_start,
      description: "Monthly service",
      number: await allocateInvoiceNumber(trx, scope),
      billing_details_encrypted: "synthetic-invoice-ciphertext",
      discount_minor: discountMinor,
      tax_minor: 0n,
      actor,
    });
    return finalizeInvoice(trx, { ...scope, invoice_id: draft.id, actor });
  }

  it("numbers invoices independently per merchant and mode", async () => {
    await inRollback(async (trx) => {
      const first = await seed(trx);
      const second = await seed(trx);

      expect(await allocateInvoiceNumber(trx, first.scope)).toBe("INV-000001");
      expect(await allocateInvoiceNumber(trx, first.scope)).toBe("INV-000002");
      expect(await allocateInvoiceNumber(trx, { ...first.scope, mode: "live" })).toBe("INV-000001");
      expect(await allocateInvoiceNumber(trx, second.scope)).toBe("INV-000001");
    });
  });

  it("continues above existing invoice numbers without a counter", async () => {
    await inRollback(async (trx) => {
      const { scope, subscription } = await seed(trx);
      for (const number of ["INV-000041", "CUSTOM-999999"]) {
        await createInvoice(trx, {
          ...scope,
          id: randomUUID(),
          customer_id: subscription.customer_id,
          currency: subscription.currency,
          number,
          actor,
        });
      }

      expect(await allocateInvoiceNumber(trx, scope)).toBe("INV-000042");
    });
  });

  it("issues an invoice while keeping its unpaid subscription pending", async () => {
    await inRollback(async (trx) => {
      const { scope, subscription } = await seed(trx);
      const invoice = await issue(trx, subscription);
      expect(invoice).toMatchObject({
        number: "INV-000001",
        status: "open",
        total_minor: 1000n,
        subscription_id: subscription.id,
        subscription_price_id: subscription.price_id,
        subscription_quantity: subscription.quantity,
      });
      expect(invoice.issued_at).toBeInstanceOf(Date);

      const current = await trx
        .selectFrom("subscriptions")
        .select("status")
        .where("id", "=", subscription.id)
        .executeTakeFirstOrThrow();
      expect(current.status).toBe("pending");

      const found = await findSubscriptionInvoice(trx, {
        ...scope,
        subscription_id: subscription.id,
        period_start: start,
      });
      expect(found?.id).toBe(invoice.id);
    });
  });

  it("activates a zero-total paid invoice exactly once", async () => {
    await inRollback(async (trx) => {
      const { scope, subscription } = await seed(trx);
      const invoice = await issue(trx, subscription, 1000n);
      expect(invoice).toMatchObject({ status: "paid", total_minor: 0n });
      expect(invoice.paid_at).toBeInstanceOf(Date);

      const current = await trx
        .selectFrom("subscriptions")
        .select(["status", "next_invoice_at"])
        .where("id", "=", subscription.id)
        .executeTakeFirstOrThrow();
      expect(current).toEqual({ status: "active", next_invoice_at: end });

      await finalizeInvoice(trx, { ...scope, invoice_id: invoice.id, actor });
      const activations = await trx
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", scope.merchant_id)
        .where("action", "=", "subscription.activated")
        .execute();
      expect(activations).toHaveLength(1);
    });
  });

  it("can recover the void document without returning it as a payable period", async () => {
    await inRollback(async (trx) => {
      const { scope, subscription } = await seed(trx);
      const invoice = await issue(trx, subscription);
      await voidInvoice(trx, { ...scope, invoice_id: invoice.id, actor });
      const lookup = {
        ...scope,
        subscription_id: subscription.id,
        period_start: start,
      };

      expect(await findSubscriptionInvoice(trx, lookup)).toBeUndefined();
      expect(await findSubscriptionInvoice(trx, lookup, { include_void: true })).toMatchObject({
        id: invoice.id,
        status: "void",
      });
    });
  });

  it("rolls back invoice, numbering, activation and audit writes together", async () => {
    await inRollback(async (trx) => {
      const { scope, subscription } = await seed(trx);
      const auditsBefore = await trx
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", scope.merchant_id)
        .orderBy("id")
        .execute();
      const savepoint = await trx.savepoint("before_issue").execute();
      const failure = new Error("synthetic failure after issuance");

      await expect(
        (async () => {
          const invoice = await issue(savepoint, subscription, 1000n);
          expect(invoice.status).toBe("paid");
          await sql.raw("SET CONSTRAINTS ALL IMMEDIATE").execute(savepoint);
          throw failure;
        })(),
      ).rejects.toBe(failure);
      await savepoint.rollbackToSavepoint("before_issue").execute();
      await savepoint.releaseSavepoint("before_issue").execute();

      expect(
        await trx
          .selectFrom("invoices")
          .select("id")
          .where("merchant_id", "=", scope.merchant_id)
          .execute(),
      ).toEqual([]);
      expect(
        await trx
          .selectFrom("invoice_items")
          .select("id")
          .where("merchant_id", "=", scope.merchant_id)
          .execute(),
      ).toEqual([]);
      expect(
        await trx
          .selectFrom("invoice_number_counters")
          .select("last_value")
          .where("merchant_id", "=", scope.merchant_id)
          .execute(),
      ).toEqual([]);
      expect(
        await trx
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", scope.merchant_id)
          .orderBy("id")
          .execute(),
      ).toEqual(auditsBefore);
      const current = await trx
        .selectFrom("subscriptions")
        .select(["status", "next_invoice_at"])
        .where("id", "=", subscription.id)
        .executeTakeFirstOrThrow();
      expect(current).toEqual({ status: "pending", next_invoice_at: start });

      expect(await issue(trx, subscription, 1000n)).toMatchObject({
        number: "INV-000001",
        status: "paid",
      });
    });
  });
});
