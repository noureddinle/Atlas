import { randomUUID } from "node:crypto";
import { LocalKeyProvider } from "@atlas/crypto";
import {
  createDatabase,
  createTaxRate,
  type DatabaseTransaction,
  findInvoicePrivateById,
  findUserById,
  updateTaxRate,
} from "@atlas/db";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { createApiCrypto } from "../../../src/modules/crypto/index.js";
import { createInvoicesService } from "../../../src/modules/invoices/service.js";
import { createMerchantsService } from "../../../src/modules/merchants/service.js";

describe.skipIf(!process.env.DATABASE_URL)("invoice VAT service PostgreSQL integration", () => {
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

  async function fixture(
    work: (input: {
      trx: DatabaseTransaction;
      invoices: ReturnType<typeof createInvoicesService>;
      merchants: ReturnType<typeof createMerchantsService>;
      context: AuthContext;
      customerId: string;
      rateId: string;
    }) => Promise<void>,
  ) {
    const trx = await db.startTransaction().execute();
    let sequence = 0;
    // Real SQL savepoints preserve service transaction rollback while keeping fixtures disposable.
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
      const merchantId = randomUUID();
      const userId = randomUUID();
      const customerId = randomUUID();
      await trx
        .insertInto("merchants")
        .values({
          id: merchantId,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Registered merchant",
          display_name: "Merchant",
          ae_number: "AE-TEST",
          ice: "123456789012345",
          identifiant_fiscal: "IF-ACTUAL",
          vat_status: "registered",
        })
        .execute();
      await trx
        .insertInto("users")
        .values({
          id: userId,
          email: `${userId}@example.invalid`,
          password_hash: "synthetic-test-hash",
          full_name: "Owner",
          email_verified_at: new Date(),
        })
        .execute();
      await trx
        .insertInto("merchant_members")
        .values({ merchant_id: merchantId, user_id: userId, role: "owner" })
        .execute();
      await trx
        .insertInto("customers")
        .values({ id: customerId, merchant_id: merchantId, mode: "test" })
        .execute();
      const user = await findUserById(trx, userId);
      if (!user) throw new Error("Missing test owner");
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
            idle_expires_at: new Date(now.getTime() + 3600000),
            expires_at: new Date(now.getTime() + 3600000),
            revoked_at: null,
          },
        },
        merchant: { merchantId, mode: "test", role: "owner" },
      };
      const rate = await createTaxRate(trx, {
        merchant_id: merchantId,
        mode: "test",
        actor: { kind: "user", id: userId },
        display_name: "TVA",
        percentage: "20",
        inclusive: false,
      });
      await work({
        trx,
        invoices: createInvoicesService({ db: serviceDb, crypto }),
        merchants: createMerchantsService({ db: serviceDb }),
        context,
        customerId,
        rateId: rate.id,
      });
    } finally {
      await trx.rollback().execute();
    }
  }

  it("scopes merchant defaults and freezes trusted issuer details with idempotent issuance", async () => {
    await fixture(async ({ trx, invoices, merchants, context, customerId, rateId }) => {
      expect((await merchants.getTaxSettings(context)).taxSettings.defaultTaxRateId).toBeNull();
      await merchants.updateTaxSettings(context, { defaultTaxRateId: rateId }, randomUUID());
      expect(
        (
          await merchants.getTaxSettings({
            ...context,
            merchant: {
              ...context.merchant,
              merchantId: context.merchant?.merchantId ?? "",
              mode: "live",
            },
          })
        ).taxSettings.defaultTaxRateId,
      ).toBeNull();
      const created = await invoices.create(
        context,
        {
          customerId,
          currency: "MAD",
          number: "INV-SERVICE",
          taxCalculation: "rates",
          items: [{ description: "Service", quantity: 1, unitAmountMinor: "1000" }],
          billingDetails: {
            issuer: {
              name: "Client supplied name",
              ice: "CLIENT-ICE",
              taxProfile: {
                identifiantFiscal: "IF-SPOOF",
                vatStatus: "registered",
                vatExemptionReason: null,
                vatExemptionReference: null,
              },
            },
            recipient: { name: "Customer snapshot" },
          },
        },
        randomUUID(),
      );
      expect(created.invoice).toMatchObject({
        taxMinor: "200",
        totalMinor: "1200",
        defaultTaxRateId: rateId,
      });
      const key = randomUUID();
      const issued = await invoices.finalize(context, created.invoice.id, key);
      expect(issued.invoice.status).toBe("open");
      const details = (await invoices.get(context, created.invoice.id)).invoice.billingDetails;
      expect(details?.issuer).toMatchObject({
        name: "Registered merchant",
        ice: "123456789012345",
        taxId: "IF-ACTUAL",
        taxProfile: { identifiantFiscal: "IF-ACTUAL", vatStatus: "registered" },
      });
      expect(details?.recipient.name).toBe("Customer snapshot");
      const audits = await trx
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", created.invoice.merchantId)
        .orderBy("id")
        .execute();
      expect(await invoices.finalize(context, created.invoice.id, key)).toEqual(issued);
      expect(
        await trx
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", created.invoice.merchantId)
          .orderBy("id")
          .execute(),
      ).toEqual(audits);
      const items = await invoices.items(context, created.invoice.id);
      expect(items.items[0]?.tax).toMatchObject({
        displayName: "TVA",
        amountMinor: "200",
        taxableAmountMinor: "1000",
      });
      await trx
        .updateTable("merchant_members")
        .set({ role: "viewer" })
        .where("merchant_id", "=", created.invoice.merchantId)
        .execute();
      await expect(invoices.finalize(context, created.invoice.id, key)).rejects.toMatchObject({
        code: "forbidden",
      });
      expect(
        await trx
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", created.invoice.merchantId)
          .orderBy("id")
          .execute(),
      ).toEqual(audits);
    });
  });

  it("rolls back fiscal encryption, audits and the idempotency claim when issuance fails", async () => {
    await fixture(async ({ trx, invoices, context, customerId, rateId }) => {
      const created = await invoices.create(
        context,
        {
          customerId,
          currency: "MAD",
          number: "INV-FAIL",
          defaultTaxRateId: rateId,
          items: [{ description: "Service", quantity: 1, unitAmountMinor: "100" }],
          billingDetails: { issuer: { name: "Draft snapshot" }, recipient: { name: "Customer" } },
        },
        randomUUID(),
      );
      const target = {
        merchant_id: created.invoice.merchantId,
        mode: created.invoice.mode,
        invoice_id: created.invoice.id,
      };
      const before = await findInvoicePrivateById(trx, target);
      await updateTaxRate(trx, {
        ...target,
        tax_rate_id: rateId,
        actor: { kind: "system", name: "api" },
        active: false,
      });
      const audits = await trx
        .selectFrom("audit_logs")
        .select("id")
        .where("merchant_id", "=", created.invoice.merchantId)
        .orderBy("id")
        .execute();
      const requests = await trx.selectFrom("idempotency_keys").selectAll().execute();
      await expect(
        invoices.finalize(context, created.invoice.id, randomUUID()),
      ).rejects.toMatchObject({ code: "conflict" });
      expect(await findInvoicePrivateById(trx, target)).toEqual(before);
      expect(
        await trx
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", created.invoice.merchantId)
          .orderBy("id")
          .execute(),
      ).toEqual(audits);
      expect(await trx.selectFrom("idempotency_keys").selectAll().execute()).toEqual(requests);
    });
  });

  it("replays historical manual responses without creating a second invoice", async () => {
    await fixture(async ({ trx, invoices, context, customerId }) => {
      const key = randomUUID();
      const body = {
        customerId,
        currency: "MAD" as const,
        taxMinor: "7",
        items: [{ description: "Manual", quantity: 1, unitAmountMinor: "100" }],
      };
      const created = await invoices.create(context, body, key);
      const {
        taxCalculation: _mode,
        defaultTaxRateId: _rate,
        issuerVatStatus: _status,
        inclusiveTaxMinor: _inclusiveTax,
        ...historical
      } = created.invoice;
      await trx
        .updateTable("idempotency_keys")
        .set({ response_body: { invoice: historical } })
        .where("merchant_id", "=", created.invoice.merchantId)
        .where("key", "=", `http:${created.invoice.mode}:${key}`)
        .execute();
      expect(await invoices.create(context, body, key)).toEqual(created);
      expect(
        await trx
          .selectFrom("invoices")
          .select("id")
          .where("merchant_id", "=", created.invoice.merchantId)
          .execute(),
      ).toEqual([{ id: created.invoice.id }]);
      const stored = await trx
        .selectFrom("idempotency_keys")
        .select("response_body")
        .where("merchant_id", "=", created.invoice.merchantId)
        .where("key", "=", `http:${created.invoice.mode}:${key}`)
        .executeTakeFirstOrThrow();
      expect(stored.response_body).toEqual({ invoice: historical });
    });
  });

  it("issues exempt invoices with the merchant's frozen exemption reason and no tax lines", async () => {
    await fixture(async ({ invoices, merchants, context, customerId }) => {
      if (context.principal.kind !== "session" || !context.merchant)
        throw new Error("Invalid test context");
      await merchants.updateProfile(
        context.principal.user.id,
        context.merchant.merchantId,
        {
          taxProfile: {
            identifiantFiscal: null,
            vatStatus: "exempt",
            vatExemptionReason: "TVA non applicable",
            vatExemptionReference: "Declared exemption",
          },
        },
        randomUUID(),
      );
      const created = await invoices.create(
        context,
        {
          customerId,
          currency: "MAD",
          number: "INV-EXEMPT",
          taxCalculation: "rates",
          items: [{ description: "Service", quantity: 1, unitAmountMinor: "100" }],
          billingDetails: { issuer: { name: "Issuer" }, recipient: { name: "Customer" } },
        },
        randomUUID(),
      );
      const issued = await invoices.finalize(context, created.invoice.id, randomUUID());
      expect(issued.invoice).toMatchObject({
        issuerVatStatus: "exempt",
        taxMinor: "0",
        inclusiveTaxMinor: "0",
        totalMinor: "100",
      });
      expect((await invoices.items(context, created.invoice.id)).items[0]?.tax).toBeNull();
      expect(
        (await invoices.get(context, created.invoice.id)).invoice.billingDetails?.issuer.taxProfile,
      ).toMatchObject({ vatStatus: "exempt", vatExemptionReason: "TVA non applicable" });
    });
  });
});
