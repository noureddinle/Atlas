import type { Config } from "@software/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@software/crypto";
import { createDatabase } from "@software/db";
import {
  createEmailJobHandler,
  createPublicHttpsSender,
  createResendTransport,
  deliverWebhooksJob,
  emailJob,
  JobQueue,
  type Logger,
  processPaymentCallbacksJob,
  publishOutboxJob,
} from "@software/infra";
import { createOutboxHandler } from "./modules/outbox/handler.js";
import { createOutboxService } from "./modules/outbox/service.js";
import { createWebhookDeliveryHandler } from "./modules/webhooks/handler.js";
import { createWebhookDeliveryService } from "./modules/webhooks/service.js";
import { createPaymentCallbacksHandler } from "./modules/callbacks/handler.js";
import { createPaymentCallbacksService } from "./modules/callbacks/service.js";

export interface WorkerAppOptions {
  config: Config;
  logger: Logger;
}

export function createWorkerApp({ config, logger }: WorkerAppOptions) {
  if (!config.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required for the email worker");
  }

  const transport = createResendTransport({
    apiKey: config.RESEND_API_KEY,
  });

  const encryption = new FieldEncryptor({
    keyProvider: createConfiguredKeyProvider(config),
  });

  const db = createDatabase(config);

  const recoveryJobs = [
    publishOutboxJob,
    deliverWebhooksJob,
    processPaymentCallbacksJob,
  ];

  const jobs = [emailJob, ...recoveryJobs];

  const queue = new JobQueue({
    connectionString: config.DATABASE_URL,
    applicationName: "software-worker",
    role: "worker",
    jobs,
    logger,
  });

  const emailHandler = createEmailJobHandler({
    encryption,
    transport,
  });

  const outboxHandler = createOutboxHandler({
    service: createOutboxService({ db }),
    queue,
  });

  const webhookHandler = createWebhookDeliveryHandler({
    service: createWebhookDeliveryService({
      db,
      encryption,
      sender: createPublicHttpsSender(),
    }),
    queue,
  });

  const paymentCallbacksHandler = createPaymentCallbacksHandler({
    service: createPaymentCallbacksService({ db }),
    queue,
  });

  const callbacksHandler = createPaymentCallbacksHandler({
    service: createPaymentCallbacksService({ db }),
    queue,
  });

  let stopRequested = false;
  let startTask: Promise<void> | undefined;
  let stopTask: Promise<void> | undefined;
  let cleanupTask: Promise<void> | undefined;

  function closeResources(): Promise<void> {
    stopRequested = true;

    cleanupTask ??= (async () => {
      try {
        await queue.stop();
      } finally {
        encryption.clearCache();
        await db.destroy();
      }
    })();

    return cleanupTask;
  }

  async function startWorkers(): Promise<void> {
    await queue.start();
    if (stopRequested) return;

    await queue.work(emailJob, emailHandler, {
      concurrency: 1,
      batchSize: 1,
    });

    if (stopRequested) return;

    await queue.work(publishOutboxJob, outboxHandler, {
      concurrency: 1,
      batchSize: 1,
    });

    if (stopRequested) return;

    await queue.work(deliverWebhooksJob, webhookHandler, {
      concurrency: 1,
      batchSize: 1,
    });

    if (stopRequested) return;

    await queue.work(
      processPaymentCallbacksJob,
      callbacksHandler,
      {
        concurrency: 1,
        batchSize: 1,
      },
    );

    if (stopRequested) return;

    for (const job of recoveryJobs) {
      await queue.schedule(
        job,
        "* * * * *",
        { version: 1 },
        {
          key: "recovery",
          timezone: "UTC",
          catchUpMissed: true,
        },
      );

      if (stopRequested) return;

      const jobId = await queue.send(job, { version: 1 });

      if (jobId === null) {
        throw new Error(
          `Failed to schedule initial ${job.name} job`,
        );
      }

      if (stopRequested) return;
    }

    for (const job of [publishOutboxJob, deliverWebhooksJob]) {
      await queue.schedule(
        job,
        "* * * * *",
        { version: 1 },
        {
          key: "recovery",
          timezone: "UTC",
          catchUpMissed: true,
        },
      );

      if (stopRequested) return;

      const jobId = await queue.send(job, { version: 1 });

      if (jobId === null) {
        throw new Error(`Failed to schedule initial ${job.name} job`);
      }

      if (stopRequested) return;
    }

    logger.info(
      { queues: jobs.map((job) => job.name) },
      "Worker ready",
    );
  }

  function start(): Promise<void> {
    if (stopRequested) {
      return Promise.reject(new Error("A stopped worker cannot be restarted"));
    }

    startTask ??= startWorkers().catch(async (error: unknown) => {
      try {
        await closeResources();
      } catch {
        logger.error({}, "Worker startup cleanup failed");
      }

      throw error;
    });

    return startTask;
  }

  function stop(): Promise<void> {
    stopRequested = true;

    stopTask ??= (async () => {
      await startTask?.catch(() => {});
      await closeResources();
    })();

    return stopTask;
  }

  return { start, stop };
}

export type WorkerApp = ReturnType<typeof createWorkerApp>;
