import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { createPublicHttpsSender, deliverWebhooksJob, type JobQueue } from "@atlas/infra";
import {
  createWebhookDeliveryHandler,
  createWebhookDeliveryService,
} from "../modules/delivery/index.js";

export const webhooksJobs = [deliverWebhooksJob];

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
  const service = createWebhookDeliveryService({
    db,
    encryption,
    sender: createPublicHttpsSender(),
  });

  await queue.work(deliverWebhooksJob, createWebhookDeliveryHandler({ service, queue }), {
    concurrency: 1,
    batchSize: 1,
  });

  await queue.schedule(
    deliverWebhooksJob,
    "* * * * *",
    { version: 1 },
    { key: "recovery", timezone: "UTC", catchUpMissed: true },
  );

  if ((await queue.send(deliverWebhooksJob, { version: 1 })) === null) {
    throw new Error("Webhook delivery was not scheduled.");
  }
}
