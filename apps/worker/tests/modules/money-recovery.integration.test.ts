import { randomUUID } from "node:crypto";
import { createDatabase } from "@atlas/db";
import {
  JobQueue,
  noopLogger,
  processPaymentJob,
  processRefundJob,
  recoverPaymentsJob,
  recoverRefundsJob,
} from "@atlas/infra";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPaymentRecoveryHandler } from "../../src/modules/payments/recovery.js";
import { createRefundRecoveryHandler } from "../../src/modules/refunds/recovery.js";

describe.skipIf(!process.env.DATABASE_URL)(
  "recovery selection to durable processing queues",
  () => {
    const databaseUrl = process.env.DATABASE_URL ?? "";
    const db = createDatabase({ DATABASE_URL: databaseUrl });
    const schema = `recovery_flow_${randomUUID().replaceAll("-", "")}`;
    let queue: JobQueue;

    beforeAll(async () => {
      queue = new JobQueue({
        connectionString: databaseUrl,
        schema,
        role: "producer",
        logger: noopLogger,
        jobs: [processPaymentJob, processRefundJob, recoverPaymentsJob, recoverRefundsJob],
      });
      await queue.start();
    });
    afterAll(async () => {
      try {
        await queue?.stop();
      } finally {
        try {
          await db.schema.dropSchema(schema).ifExists().cascade().execute();
        } finally {
          await db.destroy();
        }
      }
    });

    it("queues stale payment/refund IDs with their owning merchant and preserves stored state", async () => {
      const trx = await db.startTransaction().execute();
      try {
        // Exercise the real selectors and pg-boss adapter without changing public
        // application rows or dispatching any provider instruction.
        await trx.schema
          .createTable("payments")
          .temporary()
          .onCommit("drop")
          .as(trx.withSchema("public").selectFrom("payments").selectAll().limit(0))
          .execute();
        await trx.schema
          .createTable("refunds")
          .temporary()
          .onCommit("drop")
          .as(trx.withSchema("public").selectFrom("refunds").selectAll().limit(0))
          .execute();
        const at = new Date(Date.now() - 10 * 60_000);
        const merchantA = randomUUID();
        const merchantB = randomUUID();
        const walletId = randomUUID();
        const providerAccountId = randomUUID();
        const paymentIds = [randomUUID(), randomUUID(), randomUUID()];
        const refundIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
        await trx
          .insertInto("payments")
          .values(
            paymentIds.map((id, index) => ({
              id,
              merchant_id: index === 0 ? merchantA : merchantB,
              wallet_id: walletId,
              provider_account_id: providerAccountId,
              payment_provider_id: 1,
              amount_minor: 1000n,
              currency: "MAD",
              order_ref: id,
              idempotency_key: id,
              request_hash: "a".repeat(64),
              status: (["created", "pending", "failed"] as const)[index] ?? "failed",
              created_at: at,
              pending_at: index === 0 ? null : at,
            })),
          )
          .execute();
        await trx
          .insertInto("refunds")
          .values(
            refundIds.map((id, index) => ({
              id,
              payment_id: paymentIds[0] ?? "",
              merchant_id: index === 0 ? merchantA : merchantB,
              wallet_id: walletId,
              provider_account_id: providerAccountId,
              payment_provider_id: 1,
              amount_minor: 500n,
              currency: "MAD",
              reason: "requested_by_customer",
              idempotency_key: id,
              request_hash: "b".repeat(64),
              reservation_transaction_id: randomUUID(),
              status:
                (["requested", "processing", "pending", "succeeded"] as const)[index] ??
                "succeeded",
              created_at: at,
              processing_started_at: index === 0 ? null : at,
            })),
          )
          .execute();
        const paymentsBefore = await trx.selectFrom("payments").selectAll().orderBy("id").execute();
        const refundsBefore = await trx.selectFrom("refunds").selectAll().orderBy("id").execute();
        const context = {
          id: randomUUID(),
          attempt: 0,
          signal: new AbortController().signal,
          logger: noopLogger,
        };
        const recoveryDb = trx.withSchema("pg_temp");
        await createPaymentRecoveryHandler({ db: recoveryDb, queue })({ version: 1 }, context);
        await createRefundRecoveryHandler({ db: recoveryDb, queue })({ version: 1 }, context);
        const payments = await queue.boss.findJobs(processPaymentJob.name);
        const refunds = await queue.boss.findJobs(processRefundJob.name);
        expect(payments.map((job) => job.data)).toEqual(
          expect.arrayContaining([
            { version: 1, merchantId: merchantA, paymentId: paymentIds[0] },
            { version: 1, merchantId: merchantB, paymentId: paymentIds[1] },
          ]),
        );
        expect(payments).toHaveLength(2);
        expect(refunds.map((job) => job.data)).toEqual(
          expect.arrayContaining([
            { version: 1, merchantId: merchantA, refundId: refundIds[0] },
            { version: 1, merchantId: merchantB, refundId: refundIds[1] },
            { version: 1, merchantId: merchantB, refundId: refundIds[2] },
          ]),
        );
        expect(refunds).toHaveLength(3);
        expect(await trx.selectFrom("payments").selectAll().orderBy("id").execute()).toEqual(
          paymentsBefore,
        );
        expect(await trx.selectFrom("refunds").selectAll().orderBy("id").execute()).toEqual(
          refundsBefore,
        );
      } finally {
        await trx.rollback().execute();
      }
    });
  },
);
