import type { Config } from "@software/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@software/crypto";
import { createDatabase } from "@software/db";
import type { EmailTransport, Logger } from "@software/infra";
import { errorFields, JobQueue } from "@software/infra";
import type { WorkerProcessingOptions, WorkerRuntime } from "./bootstrap/index.js";
import { createWorkerModules, recoveryJobs, waitForWorkerDatabase } from "./bootstrap/index.js";
import { createConfiguredEmailTransport } from "./clients/index.js";
import {
  createConfiguredAssistantProgress,
  type ManagedAssistantProgress,
} from "./bootstrap/assistant/progress.js";

export interface WorkerAppOptions {
  config: Config;
  logger: Logger;
  /** Caller-provided transport; otherwise use the configured email provider. */
  emailTransport?: EmailTransport;
  /** Bind real provider adapters to this worker's shared database and encryption clients. */
  configureProcessing?(runtime: WorkerRuntime): WorkerProcessingOptions;
}

export function createWorkerApp({
  config,
  logger,
  configureProcessing,
  emailTransport,
}: WorkerAppOptions) {
  const transport = emailTransport ?? createConfiguredEmailTransport(config);
  const encryption = new FieldEncryptor({ keyProvider: createConfiguredKeyProvider(config) });
  const db = createDatabase(config);
  const lifecycle = new AbortController();

  let queue: JobQueue | undefined;
  let assistantProgress: ManagedAssistantProgress | undefined;
  let stopRequested = false;
  let startTask: Promise<void> | undefined;
  let stopTask: Promise<void> | undefined;
  let cleanupTask: Promise<void> | undefined;

  function closeResources(): Promise<void> {
    stopRequested = true;
    lifecycle.abort(new Error("Worker stopping."));

    cleanupTask ??= (async () => {
      try {
        await queue?.stop();
      } finally {
        try {
          await assistantProgress?.close();
        } finally {
          encryption.clearCache();
          await db.destroy();
        }
      }
    })();

    return cleanupTask;
  }

  async function startWorkers(): Promise<void> {
    lifecycle.signal.throwIfAborted();
    await waitForWorkerDatabase({ config, logger, signal: lifecycle.signal });
    lifecycle.signal.throwIfAborted();
    assistantProgress = await createConfiguredAssistantProgress(
      config,
      encryption,
      logger,
    );

    lifecycle.signal.throwIfAborted();

    const runtime: WorkerRuntime = {
      config,
      logger,
      db,
      encryption,
      ...(assistantProgress.store
        ? { assistantProgress: assistantProgress.store }
        : {}),
    };
    const processing = configureProcessing?.(runtime) ?? {};
    const modules = createWorkerModules({ runtime, transport, processing });

    queue = new JobQueue({
      connectionString: config.DATABASE_URL,
      ...(config.JOB_QUEUE_DATABASE_ROLE !== undefined
        ? { databaseRole: config.JOB_QUEUE_DATABASE_ROLE }
        : {}),
      applicationName: "software-worker",
      role: "worker",
      jobs: modules.jobs,
      logger,
    });
    await queue.start();
    lifecycle.signal.throwIfAborted();
    await modules.register(queue, lifecycle.signal);

    for (const job of recoveryJobs) {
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
      if (jobId === null) throw new Error(`Failed to schedule initial ${job.name} job`);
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
