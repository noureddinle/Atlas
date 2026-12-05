import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { deliverWebhooksJob, publishOutboxJob } from "@atlas/infra";
import { describe, expect, it, vi } from "vitest";
import { createDeliveryWake, startJobs } from "../../src/app/jobs.js";

function fakeQueue(sent: string | null = "job") {
  return {
    send: vi.fn(async () => sent),
    work: vi.fn(async () => "worker"),
    schedule: vi.fn(async () => {}),
  };
}

describe("delivery wake", () => {
  it("enqueues delivery in the fan-out transaction", async () => {
    const queue = fakeQueue();
    const trx = {} as DatabaseTransaction;

    await createDeliveryWake(queue)(trx);

    expect(queue.send).toHaveBeenCalledWith(
      deliverWebhooksJob,
      { version: 1 },
      { transaction: trx },
    );
  });

  it("fails the fan-out when the job is not created", async () => {
    await expect(createDeliveryWake(fakeQueue(null))({} as DatabaseTransaction)).rejects.toThrow(
      "not scheduled",
    );
  });
});

describe("webhooks jobs", () => {
  it.each([deliverWebhooksJob, publishOutboxJob])(
    "works $name, schedules it every minute and runs it once at startup",
    async (job) => {
      const queue = fakeQueue();

      await startJobs(queue, { db: {} as DatabaseClient, encryption: { decrypt: vi.fn() } });

      expect(queue.work).toHaveBeenCalledWith(job, expect.any(Function), {
        concurrency: 1,
        batchSize: 1,
      });
      expect(queue.schedule).toHaveBeenCalledWith(
        job,
        "* * * * *",
        { version: 1 },
        { key: "recovery", timezone: "UTC", catchUpMissed: true },
      );
      expect(queue.send).toHaveBeenCalledWith(job, { version: 1 });
    },
  );
});
