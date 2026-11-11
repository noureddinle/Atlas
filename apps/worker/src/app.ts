import type { Config } from "@software/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@software/crypto";
import { createDatabase } from "@software/db";
import type { Logger } from "@software/infra";
import { createResendTransport, errorFields, JobQueue } from "@software/infra";
import type { WorkerProcessingOptions, WorkerRuntime } from "./bootstrap/index.js";
import { createWorkerModules, recoveryJobs, waitForWorkerDatabase } from "./bootstrap/index.js";

export interface WorkerAppOptions {
  config: Config;
  logger: Logger;
  /** Bind real provider adapters to this worker's shared database and encryption clients. */
  configureProcessing?(runtime: WorkerRuntime): WorkerProcessingOptions;
}

export function createWorkerApp({ config, logger, configureProcessing }: WorkerAppOptions) {
  if (!config.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required for the email worker");
  }
  const transport = createResendTransport({ apiKey: config.RESEND_API_KEY });
  const encryption = new FieldEncryptor({ keyProvider: createConfiguredKeyProvider(config) });
  const db = createDatabase(config);
  const lifecycle = new AbortController();

  let queue: JobQueue | undefined;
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
        encryption.clearCache();
        await db.destroy();
      }
    })();
    return cleanupTask;
  }

  async function startWorkers(): Promise<void> {
    lifecycle.signal.throwIfAborted();
    await waitForWorkerDatabase({ config, logger, signal: lifecycle.signal });
    lifecycle.signal.throwIfAborted();
    const runtime: WorkerRuntime = { config, logger, db, encryption };
    const processing = configureProcessing?.(runtime) ?? {};
    const modules = createWorkerModules({ runtime, transport, processing });

    queue = new JobQueue({
      connectionString: config.DATABASE_URL,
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
