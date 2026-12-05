import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import {
  createPublicHttpsSender,
  deliverWebhooksJob,
  type JobQueue,
  publishOutboxJob,
} from "@atlas/infra";
import {
  createWebhookDeliveryHandler,
  createWebhookDeliveryService,
} from "../modules/delivery/index.js";
import { createOutboxSweeper, createOutboxSweepHandler } from "../modules/fan-out/index.js";

/** Every job this service sends or works. The queue rejects any other. */
export const webhooksJobs = [deliverWebhooksJob, publishOutboxJob];

export interface WebhooksJobsOptions {
  db: DatabaseClient;
  encryption: Pick<FieldEncryptor, "decrypt">;
}

/** Sent with the deliveries it announces: both commit, or neither does. */
export function createDeliveryWake(queue: Pick<JobQueue, "send">) {
  return async (trx: DatabaseTransaction): Promise<void> => {
    const jobId = await queue.send(deliverWebhooksJob, { version: 1 }, { transaction: trx });

    if (jobId === null) throw new Error("Webhook delivery was not scheduled.");
  };
}

export async function startJobs(
  queue: Pick<JobQueue, "send" | "work" | "schedule">,
  { db, encryption }: WebhooksJobsOptions,
): Promise<void> {
  const deliveries = createWebhookDeliveryService({
    db,
    encryption,
    sender: createPublicHttpsSender(),
  });
  const sweeper = createOutboxSweeper({ db, enqueueDeliveries: createDeliveryWake(queue) });
  const options = { concurrency: 1, batchSize: 1 };

  await queue.work(
    deliverWebhooksJob,
    createWebhookDeliveryHandler({ service: deliveries, queue }),
    options,
  );
  await queue.work(publishOutboxJob, createOutboxSweepHandler({ sweeper, queue }), options);

  // Both run every minute: retries fall due and stragglers age with no event
  // to wake them. One run now catches up on whatever happened while no
  // instance was running.
  for (const job of webhooksJobs) {
    await queue.schedule(
      job,
      "* * * * *",
      { version: 1 },
      { key: "recovery", timezone: "UTC", catchUpMissed: true },
    );

    if ((await queue.send(job, { version: 1 })) === null) {
      throw new Error(`Failed to schedule ${job.name}`);
    }
  }
}
