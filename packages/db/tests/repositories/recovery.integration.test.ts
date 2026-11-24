import type { Insertable } from "kysely";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase, type Database, type DatabaseTransaction } from "../../src/client/index.js";
import { listRecoverablePayments } from "../../src/repositories/payments/recovery.js";
import { listRecoverableRefunds } from "../../src/repositories/refunds/recovery.js";

const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const cutoff = new Date("2026-11-24T09:55:00.000Z");
const old = new Date(cutoff.getTime() - 1);
const recent = new Date(cutoff.getTime() + 1);
const merchantA = id(900);
const merchantB = id(901);

function payment(value: number): Insertable<Database["payments"]> {
  return {
    id: id(value),
    merchant_id: value % 2 === 0 ? merchantA : merchantB,
    wallet_id: id(902),
    provider_account_id: id(903),
    payment_provider_id: 1,
    amount_minor: 1000n,
    currency: "MAD",
    order_ref: `recovery-payment-${value}`,
    idempotency_key: `recovery-payment-${value}`,
    request_hash: "a".repeat(64),
    status: "created",
    created_at: old,
    pending_at: null,
  };
}

function refund(value: number): Insertable<Database["refunds"]> {
  return {
    id: id(value),
    merchant_id: value % 2 === 0 ? merchantA : merchantB,
    payment_id: id(904),
    wallet_id: id(902),
    provider_account_id: id(903),
    payment_provider_id: 1,
    amount_minor: 500n,
    currency: "MAD",
    reason: "requested_by_customer",
    idempotency_key: `recovery-refund-${value}`,
    request_hash: "b".repeat(64),
    reservation_transaction_id: id(905),
    status: "requested",
    created_at: old,
    processing_started_at: null,
  };
}

describe.skipIf(!process.env.DATABASE_URL)("money recovery selection PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function run(work: (trx: DatabaseTransaction) => Promise<void>) {
    const trx = await db.startTransaction().execute();
    try {
      // Copy actual column types/defaults. Omit triggers and foreign keys so
      // selection tests can also represent incomplete historical records.
      await sql
        .raw("CREATE TEMP TABLE payments (LIKE public.payments INCLUDING DEFAULTS) ON COMMIT DROP")
        .execute(trx);
      await sql
        .raw("CREATE TEMP TABLE refunds (LIKE public.refunds INCLUDING DEFAULTS) ON COMMIT DROP")
        .execute(trx);
      await sql.raw("SET LOCAL search_path TO pg_temp, pg_catalog").execute(trx);
      await work(trx);
    } finally {
      await trx.rollback().execute();
    }
  }

  describe("payments", () => {
    it("selects stale created/pending rows across merchants using the correct timestamp", () =>
      run(async (trx) => {
        await trx
          .insertInto("payments")
          .values([
            payment(1),
            { ...payment(2), status: "pending", created_at: recent, pending_at: old },
            { ...payment(3), created_at: cutoff },
            { ...payment(4), created_at: recent },
            { ...payment(5), status: "pending", pending_at: cutoff },
            { ...payment(6), status: "pending", pending_at: recent },
            { ...payment(7), status: "pending", pending_at: null },
          ])
          .execute();
        expect(await listRecoverablePayments(trx, { stale_before: cutoff })).toEqual([
          { payment_id: id(1), merchant_id: merchantB },
          { payment_id: id(2), merchant_id: merchantA },
        ]);
      }));

    it.each(["succeeded", "failed", "canceled", "partially_refunded", "refunded"] as const)(
      "excludes terminal status %s even with old timestamps",
      (status) =>
        run(async (trx) => {
          await trx
            .insertInto("payments")
            .values({
              ...payment(1),
              status,
              pending_at: old,
            })
            .execute();
          expect(await listRecoverablePayments(trx, { stale_before: cutoff })).toEqual([]);
        }),
    );

    it.each(["request_hash", "idempotency_key", "wallet_id", "provider_account_id"] as const)(
      "excludes rows without %s",
      (field) =>
        run(async (trx) => {
          await trx
            .insertInto("payments")
            .values({ ...payment(1), [field]: null })
            .execute();
          expect(await listRecoverablePayments(trx, { stale_before: cutoff })).toEqual([]);
        }),
    );

    it("paginates in UUID order without repeating or losing rows", () =>
      run(async (trx) => {
        await trx
          .insertInto("payments")
          .values(Array.from({ length: 205 }, (_, index) => payment(205 - index)))
          .execute();
        const first = await listRecoverablePayments(trx, { stale_before: cutoff });
        const second = await listRecoverablePayments(trx, {
          stale_before: cutoff,
          after_payment_id: first.at(-1)?.payment_id ?? "",
          limit: 100,
        });
        const third = await listRecoverablePayments(trx, {
          stale_before: cutoff,
          after_payment_id: second.at(-1)?.payment_id ?? "",
          limit: 100,
        });
        expect([first.length, second.length, third.length]).toEqual([100, 100, 5]);
        expect([...first, ...second, ...third].map((row) => row.payment_id)).toEqual(
          Array.from({ length: 205 }, (_, index) => id(index + 1)),
        );
      }));

    it("accepts limit one and an uppercase valid cursor", () =>
      run(async (trx) => {
        const firstId = "00000000-0000-4000-8000-00000000000a";
        const nextId = "00000000-0000-4000-8000-00000000000b";
        await trx
          .insertInto("payments")
          .values([
            { ...payment(1), id: firstId },
            { ...payment(2), id: nextId },
          ])
          .execute();
        expect(
          await listRecoverablePayments(trx, {
            stale_before: cutoff,
            after_payment_id: firstId.toUpperCase(),
            limit: 1,
          }),
        ).toEqual([{ payment_id: nextId, merchant_id: merchantA }]);
      }));

    it("does not mutate payment state while listing candidates", () =>
      run(async (trx) => {
        await trx.insertInto("payments").values(payment(1)).execute();
        const before = await trx.selectFrom("payments").selectAll().execute();
        await listRecoverablePayments(trx, { stale_before: cutoff });
        expect(await trx.selectFrom("payments").selectAll().execute()).toEqual(before);
      }));
  });

  describe("refunds", () => {
    it("selects stale requested/processing/pending rows using their lifecycle timestamp", () =>
      run(async (trx) => {
        await trx
          .insertInto("refunds")
          .values([
            refund(1),
            { ...refund(2), status: "processing", created_at: recent, processing_started_at: old },
            { ...refund(3), status: "pending", created_at: recent, processing_started_at: old },
            { ...refund(4), created_at: cutoff },
            { ...refund(5), created_at: recent },
            { ...refund(6), status: "processing", processing_started_at: cutoff },
            { ...refund(7), status: "pending", processing_started_at: recent },
            { ...refund(8), status: "processing", processing_started_at: null },
            { ...refund(9), status: "pending", processing_started_at: null },
          ])
          .execute();
        expect(await listRecoverableRefunds(trx, { stale_before: cutoff })).toEqual([
          { refund_id: id(1), merchant_id: merchantB },
          { refund_id: id(2), merchant_id: merchantA },
          { refund_id: id(3), merchant_id: merchantB },
        ]);
      }));

    it.each(["succeeded", "failed", "canceled"] as const)("excludes terminal status %s", (status) =>
      run(async (trx) => {
        await trx
          .insertInto("refunds")
          .values({
            ...refund(1),
            status,
            processing_started_at: old,
          })
          .execute();
        expect(await listRecoverableRefunds(trx, { stale_before: cutoff })).toEqual([]);
      }),
    );

    it.each([
      "merchant_id",
      "currency",
      "payment_provider_id",
      "wallet_id",
      "provider_account_id",
      "reservation_transaction_id",
      "request_hash",
      "idempotency_key",
      "reason",
    ] as const)("excludes rows without %s", (field) =>
      run(async (trx) => {
        await trx
          .insertInto("refunds")
          .values({ ...refund(1), [field]: null })
          .execute();
        expect(await listRecoverableRefunds(trx, { stale_before: cutoff })).toEqual([]);
      }),
    );

    it("paginates across merchants and excludes rows finalized between pages", () =>
      run(async (trx) => {
        await trx
          .insertInto("refunds")
          .values(Array.from({ length: 205 }, (_, index) => refund(205 - index)))
          .execute();
        const first = await listRecoverableRefunds(trx, { stale_before: cutoff });
        await trx
          .updateTable("refunds")
          .set({ status: "succeeded" })
          .where("id", "=", id(101))
          .execute();
        const second = await listRecoverableRefunds(trx, {
          stale_before: cutoff,
          after_refund_id: id(100),
        });
        const third = await listRecoverableRefunds(trx, {
          stale_before: cutoff,
          after_refund_id: second.at(-1)?.refund_id ?? "",
        });
        expect([first.length, second.length, third.length]).toEqual([100, 100, 4]);
        expect([...first, ...second, ...third].map((row) => row.refund_id)).toEqual(
          Array.from({ length: 205 }, (_, index) => id(index + 1)).filter(
            (value) => value !== id(101),
          ),
        );
      }));

    it("accepts limit one and an uppercase valid cursor", () =>
      run(async (trx) => {
        const firstId = "00000000-0000-4000-8000-00000000000a";
        const nextId = "00000000-0000-4000-8000-00000000000b";
        await trx
          .insertInto("refunds")
          .values([
            { ...refund(1), id: firstId },
            { ...refund(2), id: nextId },
          ])
          .execute();
        expect(
          await listRecoverableRefunds(trx, {
            stale_before: cutoff,
            after_refund_id: firstId.toUpperCase(),
            limit: 1,
          }),
        ).toEqual([{ refund_id: nextId, merchant_id: merchantA }]);
      }));

    it("preserves reservations and processing metadata while listing", () =>
      run(async (trx) => {
        await trx
          .insertInto("refunds")
          .values({
            ...refund(1),
            status: "pending",
            processing_started_at: old,
          })
          .execute();
        const before = await trx.selectFrom("refunds").selectAll().execute();
        await listRecoverableRefunds(trx, { stale_before: cutoff });
        expect(await trx.selectFrom("refunds").selectAll().execute()).toEqual(before);
      }));
  });
});
