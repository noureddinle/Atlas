import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineJob } from "../../src/queue/definition.js";
import { JobQueue } from "../../src/queue/job-queue.js";
import { PermanentJobError } from "../../src/shared/errors.js";
import { eventually, recordingLogger } from "../support/helpers.js";

const DATABASE_URL = process.env.INFRA_TEST_DATABASE_URL;

type DeliverPayload = { deliveryId: string };
const parseDeliver = (data: unknown): DeliverPayload => {
  const value = data as Partial<DeliverPayload> | null;
  if (!value || typeof value.deliveryId !== "string" || value.deliveryId.length === 0) {
    throw new Error("deliveryId is required");
  }
  return { deliveryId: value.deliveryId };
};

describe.skipIf(!DATABASE_URL)("JobQueue (Postgres)", () => {
  const schema = `infra_test_${randomUUID().slice(0, 8)}`;
  const fast = { retryDelaySeconds: 0, retryBackoff: false } as const;
  const deliver = defineJob({
    name: "webhooks.deliver",
    parse: parseDeliver,
    queue: { ...fast, retryLimit: 2 },
  });
  const flaky = defineJob({
    name: "test.flaky",
    parse: parseDeliver,
    queue: { ...fast, retryLimit: 3 },
  });
  const doomed = defineJob({
    name: "test.doomed",
    parse: parseDeliver,
    queue: { ...fast, retryLimit: 5 },
  });
  const exhausted = defineJob({
    name: "test.exhausted",
    parse: parseDeliver,
    queue: { ...fast, retryLimit: 1 },
  });
  const txJob = defineJob({ name: "test.transactional", parse: parseDeliver });
  const notRegistered = defineJob({ name: "test.unregistered", parse: parseDeliver });

  const fastPolling = { pollingIntervalSeconds: 0.5, notifyPollingIntervalSeconds: 0.5 };
  const { logs, logger } = recordingLogger();
  let queue: JobQueue;
  let db: Kysely<{ orders: { id: string } }>;

  beforeAll(async () => {
    db = new Kysely({
      dialect: new PostgresDialect({
        pool: new pg.Pool({ connectionString: DATABASE_URL, max: 2 }),
      }),
    });
    queue = new JobQueue({
      connectionString: DATABASE_URL as string,
      schema,
      jobs: [deliver, flaky, doomed, exhausted, txJob],
      applicationName: "infra-test",
      logger,
      stopTimeoutMs: 3_000,
    });
    await queue.start();
    await sql`create table if not exists ${sql.id(schema, "orders")} (id text primary key)`.execute(
      db,
    );
  });

  afterAll(async () => {
    await queue?.stop();
    await sql`drop schema if exists ${sql.id(schema)} cascade`.execute(db);
    await db?.destroy();
  });

  it("provisions queues and their dead-letter queues", async () => {
    const live = await queue.boss.getQueue("webhooks.deliver");
    const dead = await queue.boss.getQueue("webhooks.deliver.dead");
    expect(live).toMatchObject({
      policy: "standard",
      retryLimit: 2,
      deadLetter: "webhooks.deliver.dead",
      notify: true,
    });
    expect(dead).not.toBeNull();
  });

  it("validates payloads and rejects unregistered jobs before touching the database", async () => {
    await expect(queue.send(deliver, { deliveryId: "" })).rejects.toMatchObject({
      code: "job_payload_invalid",
    });
    await expect(queue.send(notRegistered, { deliveryId: "d" })).rejects.toMatchObject({
      code: "unknown_job",
    });
  });

  it("delivers a job to its handler with id, attempt and signal", async () => {
    const seen: Array<{ payload: DeliverPayload; attempt: number; hasSignal: boolean }> = [];
    await queue.work(deliver, async (payload, ctx) => {
      seen.push({ payload, attempt: ctx.attempt, hasSignal: ctx.signal instanceof AbortSignal });
    });
    const id = await queue.send(deliver, { deliveryId: "dlv_1" });
    expect(id).toEqual(expect.any(String));
    await eventually(() => seen.length === 1);
    expect(seen[0]).toEqual({ payload: { deliveryId: "dlv_1" }, attempt: 0, hasSignal: true });
    const [job] = await queue.boss.findJobs(deliver.name, { id: id as string });
    await eventually(
      async () =>
        (await queue.boss.findJobs(deliver.name, { id: id as string }))[0]?.state === "completed",
    );
    expect(job).toBeDefined();
  });

  it("retries transient failures and succeeds", async () => {
    const attempts: number[] = [];
    await queue.work(
      flaky,
      async (_payload, ctx) => {
        attempts.push(ctx.attempt);
        if (ctx.attempt < 2) {
          throw new Error("paymentProvider timeout");
        }
      },
      fastPolling,
    );
    const id = (await queue.send(flaky, { deliveryId: "dlv_2" })) as string;
    await eventually(
      async () => (await queue.boss.findJobs(flaky.name, { id }))[0]?.state === "completed",
      15_000,
    );
    expect(attempts).toEqual([0, 1, 2]);
  });

  it("dead-letters a PermanentJobError without using the remaining retries", async () => {
    let calls = 0;
    await queue.work(doomed, async () => {
      calls += 1;
      throw new PermanentJobError("payment no longer exists");
    });
    const id = (await queue.send(doomed, { deliveryId: "dlv_3" })) as string;
    await eventually(
      async () => (await queue.boss.findJobs(doomed.name, { id }))[0]?.state === "failed",
    );
    await eventually(async () => (await queue.boss.findJobs("test.doomed.dead")).length === 1);
    expect(calls).toBe(1);
    const [dead] = await queue.boss.findJobs<DeliverPayload>("test.doomed.dead");
    expect(dead?.data).toEqual({ deliveryId: "dlv_3" });
  });

  it("dead-letters a job once its retries are exhausted", async () => {
    let calls = 0;
    await queue.work(
      exhausted,
      async () => {
        calls += 1;
        throw new Error("still broken");
      },
      fastPolling,
    );
    await queue.send(exhausted, { deliveryId: "dlv_4" });
    await eventually(
      async () => (await queue.boss.findJobs("test.exhausted.dead")).length === 1,
      15_000,
    );
    expect(calls).toBe(2);
    expect(logs.some((l) => l.msg === "job failed, will retry")).toBe(true);
  });

  it("inserts a job only if the surrounding Kysely transaction commits", async () => {
    await expect(
      db.transaction().execute(async (trx) => {
        await sql`insert into ${sql.id(schema, "orders")} (id) values ('ord_rolled_back')`.execute(
          trx,
        );
        await queue.send(txJob, { deliveryId: "ord_rolled_back" }, { transaction: trx });
        throw new Error("business rule failed");
      }),
    ).rejects.toThrow("business rule failed");

    await db.transaction().execute(async (trx) => {
      await sql`insert into ${sql.id(schema, "orders")} (id) values ('ord_committed')`.execute(trx);
      await queue.send(txJob, { deliveryId: "ord_committed" }, { transaction: trx });
    });

    const jobs = await queue.boss.findJobs<DeliverPayload>(txJob.name);
    expect(jobs.map((j) => j.data.deliveryId)).toEqual(["ord_committed"]);
  });

  it("sendMany enqueues a batch and returns ids", async () => {
    const ids = await queue.sendMany(txJob, [{ deliveryId: "b1" }, { deliveryId: "b2" }]);
    expect(ids).toHaveLength(2);
  });

  it("schedules and unschedules a cron job", async () => {
    await queue.schedule(
      txJob,
      "*/5 * * * *",
      { deliveryId: "sweep" },
      { key: "sweep", timezone: "Africa/Casablanca" },
    );
    const schedules = await queue.boss.getSchedules(txJob.name);
    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      cron: "*/5 * * * *",
      timezone: "Africa/Casablanca",
      key: "sweep",
    });
    await queue.unschedule(txJob, "sweep");
    expect(await queue.boss.getSchedules(txJob.name)).toHaveLength(0);
  });

  it("exposes stats and a health check", async () => {
    const stats = await queue.stats(deliver);
    expect(stats).toMatchObject({ name: "webhooks.deliver" });
    await expect(queue.healthCheck().check(new AbortController().signal)).resolves.toBeUndefined();
  });

  it("refuses to start when a queue's policy has drifted", async () => {
    const singleton = defineJob({
      name: "webhooks.deliver",
      parse: parseDeliver,
      queue: { policy: "singleton" },
    });
    const other = new JobQueue({
      connectionString: DATABASE_URL as string,
      schema,
      jobs: [singleton],
      role: "producer",
    });
    await expect(other.start()).rejects.toThrow(/exists with policy "standard"/);
    // start() closed its own pool on failure: nothing is left running.
    await expect(other.healthCheck().check(new AbortController().signal)).rejects.toMatchObject({
      code: "invalid_state",
    });
  });

  it("a producer sends but does not work", async () => {
    const producer = new JobQueue({
      connectionString: DATABASE_URL as string,
      schema,
      jobs: [txJob],
      role: "producer",
    });
    await producer.start();
    await expect(producer.send(txJob, { deliveryId: "from-api" })).resolves.toEqual(
      expect.any(String),
    );
    await expect(producer.work(txJob, async () => {})).rejects.toMatchObject({
      code: "invalid_state",
    });
    await producer.stop();
  });
});
