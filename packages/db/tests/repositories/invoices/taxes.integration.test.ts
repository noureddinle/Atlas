import { randomUUID } from "node:crypto";
import { type ControlledTransaction, sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  type Database,
  type DatabaseTransaction,
} from "../../../src/client/index.js";
import {
  createInvoice,
  finalizeInvoice,
  findInvoiceById,
  listInvoiceItems,
  replaceInvoiceItems,
  updateInvoiceDraft,
  updateInvoiceMetadata,
} from "../../../src/repositories/invoices/index.js";
import { updateMerchantProfile } from "../../../src/repositories/merchants/commands.js";
import { updateMerchantTaxSettings } from "../../../src/repositories/merchants/tax-settings.js";
import { createTaxRate, updateTaxRate } from "../../../src/repositories/tax-rates/commands.js";

const actor = { kind: "system", name: "api" } as const;
const profile = {
  identifiantFiscal: "IF-TEST",
  vatStatus: "registered",
  vatExemptionReason: null,
  vatExemptionReference: null,
} as const;

describe.skipIf(!process.env.DATABASE_URL)("invoice VAT PostgreSQL integration", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function check(trx: DatabaseTransaction) {
    await sql.raw("SET CONSTRAINTS ALL IMMEDIATE").execute(trx);
    await sql.raw("SET CONSTRAINTS ALL DEFERRED").execute(trx);
  }

  async function inRollback(work: (trx: ControlledTransaction<Database>) => Promise<void>) {
    const trx = await db.startTransaction().execute();
    try {
      await work(trx);
      await check(trx);
    } finally {
      await trx.rollback().execute();
    }
  }

  async function seed(trx: DatabaseTransaction) {
    const scope = { merchant_id: randomUUID(), mode: "test" as const };
    const customerId = randomUUID();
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
        identifiant_fiscal: profile.identifiantFiscal,
      })
      .execute();
    await trx
      .insertInto("customers")
      .values({ id: customerId, ...scope, name_encrypted: "synthetic-customer-ciphertext" })
      .execute();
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
      percentage: "20.00",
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
    const create = { ...scope, actor, id: randomUUID(), customer_id: customerId, currency: "MAD" };
    return { scope, create, exclusive, inclusive, zero };
  }

  it("reconciles mixed rates, line opt-out, zero rates and exact discount allocations", async () => {
    await inRollback(async (trx) => {
      const { scope, create, exclusive, inclusive, zero } = await seed(trx);
      const invoice = await createInvoice(trx, {
        ...create,
        tax_calculation: "rates",
        discount_minor: 3n,
        items: [
          { description: "Exclusive", quantity: 1, unit_amount_minor: 100n },
          {
            description: "Inclusive",
            quantity: 1,
            unit_amount_minor: 120n,
            tax_rate_id: inclusive.id,
          },
          { description: "Opt-out", quantity: 1, unit_amount_minor: 100n, tax_rate_id: null },
          { description: "Zero rate", quantity: 1, unit_amount_minor: 1n, tax_rate_id: zero.id },
        ],
      });
      expect(invoice).toMatchObject({
        tax_calculation: "rates",
        default_tax_rate_id: exclusive.id,
        issuer_vat_status: "registered",
        subtotal_minor: 321n,
        discount_minor: 3n,
        tax_minor: 40n,
        inclusive_tax_minor: 20n,
        total_minor: 338n,
      });
      const target = { ...scope, invoice_id: invoice.id, actor };
      const items = await listInvoiceItems(trx, target);
      expect(items.map((item) => item.discount_minor)).toEqual([1n, 1n, 1n, 0n]);
      expect(items.map((item) => item.tax?.amount_minor ?? null)).toEqual([20n, 20n, null, 0n]);
      await check(trx);
      await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: zero.id });
      expect(await updateInvoiceDraft(trx, { ...target, discount_minor: 4n })).toMatchObject({
        default_tax_rate_id: exclusive.id,
        total_minor: 337n,
      });
      expect((await listInvoiceItems(trx, target)).map((item) => item.id)).toEqual(
        items.map((item) => item.id),
      );
      await check(trx);
      expect(await updateInvoiceDraft(trx, { ...target, default_tax_rate_id: null })).toMatchObject(
        { default_tax_rate_id: null, tax_minor: 20n, inclusive_tax_minor: 20n, total_minor: 317n },
      );
    });
  });

  it("keeps legacy manual invoices and activates calculation from line selections", async () => {
    await inRollback(async (trx) => {
      const { scope, create, exclusive } = await seed(trx);
      const invoice = await createInvoice(trx, {
        ...create,
        discount_minor: 1n,
        tax_minor: 7n,
        items: [{ description: "Manual", quantity: 1, unit_amount_minor: 100n }],
      });
      const target = { ...scope, invoice_id: invoice.id, actor };
      expect(invoice).toMatchObject({
        tax_calculation: "manual",
        default_tax_rate_id: null,
        total_minor: 106n,
      });
      expect((await listInvoiceItems(trx, target))[0]).toMatchObject({
        discount_minor: 0n,
        tax: null,
      });
      await check(trx);
      expect(
        await replaceInvoiceItems(trx, {
          ...target,
          items: [
            {
              description: "Calculated",
              quantity: 1,
              unit_amount_minor: 100n,
              tax_rate_id: exclusive.id,
            },
          ],
        }),
      ).toMatchObject({ tax_calculation: "rates", tax_minor: 20n, total_minor: 119n });
      await expect(updateInvoiceDraft(trx, { ...target, tax_minor: 0n })).rejects.toMatchObject({
        code: "invalid_tax_configuration",
      });
      await expect(
        updateInvoiceDraft(trx, { ...target, tax_calculation: "manual" }),
      ).rejects.toMatchObject({ code: "invalid_tax_configuration" });
      await check(trx);
      await replaceInvoiceItems(trx, {
        ...target,
        items: [{ description: "No tax", quantity: 1, unit_amount_minor: 101n, tax_rate_id: null }],
      });
      expect((await listInvoiceItems(trx, target))[0]).toMatchObject({
        tax: null,
        tax_rate_override: true,
      });
    });
  });

  it("freezes issued snapshots across rate archive, label edits and merchant VAT changes", async () => {
    await inRollback(async (trx) => {
      const { scope, create, exclusive } = await seed(trx);
      const invoice = await createInvoice(trx, {
        ...create,
        tax_calculation: "rates",
        number: "INV-VAT",
        billing_details_encrypted: "synthetic-ciphertext",
        items: [{ description: "Service", quantity: 1, unit_amount_minor: 100n }],
      });
      const target = { ...scope, invoice_id: invoice.id, actor };
      await updateTaxRate(trx, {
        ...scope,
        tax_rate_id: exclusive.id,
        actor,
        display_name: "TVA au jour de facture",
      });
      await expect(finalizeInvoice(trx, target)).rejects.toMatchObject({
        code: "billing_snapshot_mismatch",
      });
      expect(await finalizeInvoice(trx, { ...target, issuer_tax_profile: profile })).toMatchObject({
        status: "open",
        tax_minor: 20n,
      });
      await check(trx);
      const issuedItems = await listInvoiceItems(trx, target);
      expect(issuedItems[0]?.tax?.display_name).toBe("TVA au jour de facture");
      await updateTaxRate(trx, {
        ...scope,
        tax_rate_id: exclusive.id,
        actor,
        display_name: "Archived",
        active: false,
      });
      await updateMerchantProfile(trx, scope.merchant_id, {
        tax_profile: {
          identifiant_fiscal: null,
          vat_status: "exempt",
          vat_exemption_reason: "Exemption declared",
          vat_exemption_reference: null,
        },
      });
      await updateInvoiceMetadata(trx, { ...target, metadata: { reference: "updated" } });
      expect(await listInvoiceItems(trx, target)).toEqual(issuedItems);
      expect(await finalizeInvoice(trx, target)).toMatchObject({ issuer_vat_status: "registered" });
      const attempt = await trx.savepoint("immutable_tax").execute();
      await expect(
        attempt
          .updateTable("invoice_item_taxes")
          .set({ amount_minor: 0n })
          .where("invoice_id", "=", invoice.id)
          .execute(),
      ).rejects.toThrow();
      await attempt.rollbackToSavepoint("immutable_tax").execute();
      await attempt.releaseSavepoint("immutable_tax").execute();
    });
  });

  it("rejects foreign, wrong-mode and archived rates, including at issuance", async () => {
    await inRollback(async (trx) => {
      const { scope, create, exclusive } = await seed(trx);
      const other = await seed(trx);
      for (const rate of [other.exclusive.id, randomUUID()]) {
        await expect(
          createInvoice(trx, { ...create, id: randomUUID(), default_tax_rate_id: rate }),
        ).rejects.toMatchObject({ code: "tax_rate_not_eligible" });
      }
      const live = await createTaxRate(trx, {
        ...scope,
        mode: "live",
        actor,
        display_name: "Live",
        percentage: "20",
        inclusive: false,
      });
      await expect(
        createInvoice(trx, { ...create, default_tax_rate_id: live.id }),
      ).rejects.toMatchObject({ code: "tax_rate_not_eligible" });
      const invoice = await createInvoice(trx, {
        ...create,
        tax_calculation: "rates",
        number: "INV-ARCHIVED",
        billing_details_encrypted: "synthetic-ciphertext",
        items: [{ description: "Service", quantity: 1, unit_amount_minor: 100n }],
      });
      await updateTaxRate(trx, { ...scope, tax_rate_id: exclusive.id, actor, active: false });
      await expect(
        finalizeInvoice(trx, {
          ...scope,
          invoice_id: invoice.id,
          actor,
          issuer_tax_profile: profile,
        }),
      ).rejects.toMatchObject({ code: "tax_rate_not_eligible" });
      expect(await findInvoiceById(trx, { ...scope, invoice_id: invoice.id })).toMatchObject({
        status: "draft",
      });
    });
  });

  it("supports explicitly exempt merchants and zero-total invoices, and blocks unknown VAT", async () => {
    await inRollback(async (trx) => {
      const { scope, create, exclusive } = await seed(trx);
      await updateMerchantTaxSettings(trx, { ...scope, default_tax_rate_id: null });
      const taxProfile = {
        identifiant_fiscal: null,
        vat_status: "exempt" as const,
        vat_exemption_reason: "TVA non applicable",
        vat_exemption_reference: "Declared exemption",
      };
      await updateMerchantProfile(trx, scope.merchant_id, { tax_profile: taxProfile });
      const invoice = await createInvoice(trx, {
        ...create,
        tax_calculation: "rates",
        discount_minor: 100n,
        number: "INV-EXEMPT",
        billing_details_encrypted: "synthetic-ciphertext",
        items: [{ description: "Service", quantity: 1, unit_amount_minor: 100n }],
      });
      const target = { ...scope, invoice_id: invoice.id, actor };
      expect(invoice).toMatchObject({
        issuer_vat_status: "exempt",
        tax_minor: 0n,
        total_minor: 0n,
      });
      expect((await listInvoiceItems(trx, target))[0]?.tax).toBeNull();
      expect(
        await finalizeInvoice(trx, {
          ...target,
          issuer_tax_profile: {
            identifiantFiscal: null,
            vatStatus: "exempt",
            vatExemptionReason: "TVA non applicable",
            vatExemptionReference: "Declared exemption",
          },
        }),
      ).toMatchObject({ status: "paid" });
      await expect(
        createInvoice(trx, { ...create, id: randomUUID(), default_tax_rate_id: exclusive.id }),
      ).rejects.toMatchObject({ code: "vat_not_registered" });
      await updateMerchantProfile(trx, scope.merchant_id, {
        tax_profile: {
          identifiant_fiscal: null,
          vat_status: "unknown",
          vat_exemption_reason: null,
          vat_exemption_reference: null,
        },
      });
      await expect(
        createInvoice(trx, { ...create, id: randomUUID(), tax_calculation: "rates" }),
      ).rejects.toMatchObject({ code: "vat_status_unknown" });
    });
  });
});
