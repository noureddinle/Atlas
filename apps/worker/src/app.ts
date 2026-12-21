import type { Config } from "@atlas/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@atlas/crypto";
import { createDatabase } from "@atlas/db";
import type { EmailTransport, EventPublisher, Logger, ObjectStorage } from "@atlas/infra";
import {
  errorFields,
  JobQueue,
  pollPayoutReturnsJob,
  recoverAccountApplicationsJob,
  recoverMainAccountOpeningsJob,
  recoverPaymentsJob,
  recoverPayoutsJob,
  recoverPotClosuresJob,
  recoverPotOpeningsJob,
  recoverPotTransfersJob,
  recoverRefundsJob,
  relayOutboxJob,
} from "@atlas/infra";
import {
  createConfiguredChatProgress,
  type ManagedChatProgress,
} from "./bootstrap/chat/progress.js";
import type { WorkerProcessingOptions, WorkerRuntime } from "./bootstrap/index.js";
import { createWorkerModules, recoveryJobs, waitForWorkerDatabase } from "./bootstrap/index.js";
import {
  createConfiguredEmailTransport,
  createConfiguredEventPublisher,
  createConfiguredStorage,
} from "./clients/index.js";

export interface WorkerAppOptions {
  config: Config;
  logger: Logger;
  emailTransport?: EmailTransport;
  configureProcessing?(runtime: WorkerRuntime): WorkerProcessingOptions;
  storage?: ObjectStorage;
  eventPublisher?: EventPublisher;
}

export function createWorkerApp({
  config,
  logger,
  configureProcessing,
  emailTransport,
  eventPublisher: injectedEventPublisher,
  storage: injectedStorage,
}: WorkerAppOptions) {
  const transport = emailTransport ?? createConfiguredEmailTransport(config);
  const keyProvider = createConfiguredKeyProvider(config);
  const encryption = new FieldEncryptor({ keyProvider });
  const db = createDatabase(config);
  const lifecycle = new AbortController();
  const ownsEventPublisher = injectedEventPublisher === undefined;
  const ownsStorage = injectedStorage === undefined;
  let eventPublisher = injectedEventPublisher;

  let queue: JobQueue | undefined;
  let chatProgress: ManagedChatProgress | undefined;
  let stopRequested = false;
  let startTask: Promise<void> | undefined;
  let stopTask: Promise<void> | undefined;
  let cleanupTask: Promise<void> | undefined;
  let storage = injectedStorage;

  function closeResources(): Promise<void> {
    stopRequested = true;
    lifecycle.abort(new Error("Worker stopping."));

    cleanupTask ??= (async () => {
      try {
        await queue?.stop();
      } finally {
        try {
          if (ownsEventPublisher) {
            await eventPublisher?.close();
          }
        } finally {
          try {
            await chatProgress?.close();
          } finally {
            try {
              if (ownsStorage) {
                storage?.close();
              }
            } finally {
              encryption.clearCache();
              keyProvider.close?.();
              await db.destroy();
            }
          }
        }
      }
    })();

    return cleanupTask;
  }

  async function startWorkers(): Promise<void> {
    lifecycle.signal.throwIfAborted();
    await waitForWorkerDatabase({ config, logger, signal: lifecycle.signal });
    lifecycle.signal.throwIfAborted();
    storage ??= createConfiguredStorage();
    eventPublisher ??= createConfiguredEventPublisher();
    chatProgress = await createConfiguredChatProgress(config, encryption, logger);

    lifecycle.signal.throwIfAborted();

    const runtime: WorkerRuntime = {
      config,
      logger,
      db,
      encryption,
      ...(storage ? { storage } : {}),
      ...(chatProgress.store ? { chatProgress: chatProgress.store } : {}),
      ...(eventPublisher ? { eventPublisher } : {}),
    };
    const processing = configureProcessing?.(runtime) ?? {};
    const modules = createWorkerModules({ runtime, transport, processing });

    queue = new JobQueue({
      connectionString: config.DATABASE_URL,
      ...(config.JOB_QUEUE_DATABASE_ROLE !== undefined
        ? { databaseRole: config.JOB_QUEUE_DATABASE_ROLE }
        : {}),
      applicationName: "atlas-worker",
      role: "worker",
      jobs: modules.jobs,
      logger,
    });
    await queue.start();
    lifecycle.signal.throwIfAborted();
    await modules.register(queue, lifecycle.signal);

    const scheduledRecoveryJobs = [
      ...recoveryJobs,
      ...(eventPublisher ? [relayOutboxJob] : []),
      ...(processing.payments ? [recoverPaymentsJob] : []),
      ...(processing.payouts ? [recoverPayoutsJob] : []),
      ...(processing.refunds ? [recoverRefundsJob] : []),
      ...(processing.potOpenings ? [recoverPotOpeningsJob] : []),
      ...(processing.potTransfers ? [recoverPotTransfersJob] : []),
      ...(processing.potClosures ? [recoverPotClosuresJob] : []),
      ...(processing.accountApplications ? [recoverAccountApplicationsJob] : []),
      ...(processing.mainAccountOpenings ? [recoverMainAccountOpeningsJob] : []),
    ];

    for (const job of scheduledRecoveryJobs) {
      lifecycle.signal.throwIfAborted();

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

      lifecycle.signal.throwIfAborted();

      const jobId = await queue.send(job, { version: 1 });

      if (jobId === null) {
        throw new Error(`Failed to schedule initial ${job.name} job`);
      }
    }

    if (processing.payoutReturns) {
      lifecycle.signal.throwIfAborted();

      await queue.schedule(
        pollPayoutReturnsJob,
        "*/15 * * * *",
        { version: 1 },
        { key: "payout-returns", timezone: "UTC", catchUpMissed: false },
      );

      lifecycle.signal.throwIfAborted();

      if ((await queue.send(pollPayoutReturnsJob, { version: 1 })) === null) {
        throw new Error(`Failed to schedule initial ${pollPayoutReturnsJob.name} job`);
      }
    }

    lifecycle.signal.throwIfAborted();
    logger.info({ queues: modules.jobs.map((job) => job.name) }, "Worker ready");
  }

  function start(): Promise<void> {
    if (stopRequested) return Promise.reject(new Error("A stopped worker cannot be restarted"));
    startTask ??= startWorkers().catch(async (error: unknown) => {
      try {
        await closeResources();
      } catch (cleanupError) {
        logger.error(errorFields(cleanupError), "Worker startup cleanup failed");
      }
      throw error;
    });
    return startTask;
  }

  function stop(): Promise<void> {
    stopRequested = true;
    lifecycle.abort(new Error("Worker stopping."));
    stopTask ??= (async () => {
      await startTask?.catch(() => {});
      await closeResources();
    })();
    return stopTask;
  }

  return { start, stop };
}

export type WorkerApp = ReturnType<typeof createWorkerApp>;
