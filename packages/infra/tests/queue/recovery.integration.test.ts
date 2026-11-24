import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { processPaymentJob, recoverPaymentsJob } from "../../src/jobs/payments/index.js";
import { processRefundJob, recoverRefundsJob } from "../../src/jobs/refunds/index.js";
import { JobQueue } from "../../src/queue/job-queue.js";

describe.skipIf(!process.env.DATABASE_URL)("money recovery queues PostgreSQL", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  const schema = `money_recovery_${randomUUID().replaceAll("-", "")}`;
  const db = new Kysely<Record<string, never>>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, max: 2 }) }),
  });
  let queue: JobQueue;
  const merchantId = randomUUID();
  const resourceId = randomUUID();
  const staleBefore = "2026-11-24T09:55:00.000Z";
  const singleton = { singletonKey: resourceId, singletonSeconds: 3600 };

  beforeAll(async () => {
    queue = new JobQueue({
      connectionString: databaseUrl,
      schema,
      jobs: [processPaymentJob, processRefundJob, recoverPaymentsJob, recoverRefundsJob],
      role: "producer",
      applicationName: "atlas-money-recovery-test",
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

  it("deduplicates processing sends per queue without mixing payments and refunds", async () => {
    const paymentPayload = { version: 1, merchantId, paymentId: resourceId } as const;
    const refundPayload = { version: 1, merchantId, refundId: resourceId } as const;
    const paymentId = await queue.send(processPaymentJob, paymentPayload, singleton);
    const refundId = await queue.send(processRefundJob, refundPayload, singleton);
    expect(paymentId).toEqual(expect.any(String));
    expect(refundId).toEqual(expect.any(String));
    expect(paymentId).not.toBe(refundId);
    expect(await queue.send(processPaymentJob, paymentPayload, singleton)).toBeNull();
    expect(await queue.send(processRefundJob, refundPayload, singleton)).toBeNull();
  });

  it("preserves payment continuation payloads and deduplicates only the same page", async () => {
    const cursor = { staleBefore, afterPaymentId: resourceId };
    const options = { singletonKey: `${staleBefore}:${resourceId}`, singletonSeconds: 3600 };
    const first = await queue.send(recoverPaymentsJob, { version: 1, cursor }, options);
    expect(first).toEqual(expect.any(String));
    expect(await queue.send(recoverPaymentsJob, { version: 1, cursor }, options)).toBeNull();
    const afterPaymentId = randomUUID();
    const next = await queue.send(
      recoverPaymentsJob,
      { version: 1, cursor: { staleBefore, afterPaymentId } },
      { ...options, singletonKey: `${staleBefore}:${afterPaymentId}` },
    );
    expect(next).toEqual(expect.any(String));
    const jobs = await queue.boss.findJobs(recoverPaymentsJob.name, { id: first ?? "" });
    expect(jobs[0]?.data).toEqual({ version: 1, cursor });
  });

  it("preserves refund continuation payloads and deduplicates only the same page", async () => {
    const cursor = { staleBefore, afterRefundId: resourceId };
    const options = { singletonKey: `${staleBefore}:${resourceId}`, singletonSeconds: 3600 };
    const first = await queue.send(recoverRefundsJob, { version: 1, cursor }, options);
    expect(first).toEqual(expect.any(String));
    expect(await queue.send(recoverRefundsJob, { version: 1, cursor }, options)).toBeNull();
    const afterRefundId = randomUUID();
    const next = await queue.send(
      recoverRefundsJob,
      { version: 1, cursor: { staleBefore, afterRefundId } },
      { ...options, singletonKey: `${staleBefore}:${afterRefundId}` },
    );
    expect(next).toEqual(expect.any(String));
    const jobs = await queue.boss.findJobs(recoverRefundsJob.name, { id: first ?? "" });
    expect(jobs[0]?.data).toEqual({ version: 1, cursor });
  });

  it("rejects malformed continuation payloads at the queue boundary", async () => {
    await expect(
      queue.send(recoverPaymentsJob, {
        version: 1,
        cursor: { staleBefore, afterPaymentId: "not-a-uuid" },
      }),
    ).rejects.toMatchObject({ code: "job_payload_invalid" });
    await expect(
      queue.send(recoverRefundsJob, {
        version: 1,
        cursor: { staleBefore: "not-a-date", afterRefundId: resourceId },
      }),
    ).rejects.toMatchObject({ code: "job_payload_invalid" });
  });

  it("persists separate minute schedules with fresh sweep payloads", async () => {
    const options = { key: "recovery", timezone: "UTC", catchUpMissed: true };
    await queue.schedule(recoverPaymentsJob, "* * * * *", { version: 1 }, options);
    await queue.schedule(recoverRefundsJob, "* * * * *", { version: 1 }, options);
    for (const name of [recoverPaymentsJob.name, recoverRefundsJob.name]) {
      expect(await queue.boss.getSchedules(name)).toEqual([
        expect.objectContaining({
          name,
          key: "recovery",
          cron: "* * * * *",
          timezone: "UTC",
          data: { version: 1 },
        }),
      ]);
    }
  });
});
