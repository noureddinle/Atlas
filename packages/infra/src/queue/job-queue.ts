import { type JobResult, PgBoss, type QueueResult } from "pg-boss";
import type { HealthCheck } from "../health/health.js";
import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";
import { parsePayload } from "./definition.js";
import { executeJob } from "./execution.js";
import {
  toPgBossConstructorOptions,
  toPgBossScheduleOptions,
  toPgBossSendOptions,
  toPgBossTransactionOptions,
  toPgBossWorkOptions,
} from "./options.js";
import { provisionQueue } from "./provisioning.js";
import type {
  AnyJob,
  JobDefinition,
  JobHandler,
  JobQueueOptions,
  ScheduleJobOptions,
  SendJobOptions,
  WorkJobOptions,
} from "./types.js";

/**
 * The Postgres job queue, built on pg-boss.
 *
 * - `defineJob` gives each queue a typed, validated payload.
 * - Queues (and their `.dead` queues) are created and kept in sync at start.
 * - Handlers return or throw; retries, backoff and dead-lettering follow the
 *   queue settings, and `PermanentJobError` skips the remaining retries.
 * - Delivery is at least once: a job can run twice (a crash after the work but
 *   before completion). Make every handler idempotent.
 */
export class JobQueue {
  readonly name = "job-queue";
  readonly #boss: PgBoss;
  readonly #jobs: Map<string, AnyJob>;
  readonly #role: "producer" | "worker";
  readonly #stopTimeoutMs: number;
  readonly #logger: Logger;
  #started = false;

  constructor(options: JobQueueOptions) {
    assertArgument(options.connectionString.length > 0, "connectionString is required");
    this.#role = options.role ?? "worker";
    this.#stopTimeoutMs = options.stopTimeoutMs ?? 8_000;
    assertPositiveInteger(this.#stopTimeoutMs, "stopTimeoutMs");
    const bossOptions = toPgBossConstructorOptions(options);
    this.#logger = childLogger(options.logger ?? noopLogger, {
      component: "job-queue",
      role: this.#role,
    });

    this.#jobs = new Map();
    for (const job of options.jobs) {
      if (this.#jobs.has(job.name)) {
        throw new InfraError("invalid_argument", `Job "${job.name}" is registered twice`);
      }
      this.#jobs.set(job.name, job);
    }

    this.#boss = new PgBoss(bossOptions);
    this.#boss.on("error", (error) => {
      this.#logger.error(errorFields(error), "pg-boss error");
    });
    this.#boss.on("warning", (warning) => {
      this.#logger.warn(errorFields(warning), "pg-boss warning");
    });
  }

  get boss(): PgBoss {
    return this.#boss;
  }

  async start(): Promise<void> {
    if (this.#started) {
      throw new InfraError("invalid_state", "Job queue already started");
    }

    try {
      await this.#boss.start({ attempts: 3 });

      for (const job of this.#jobs.values()) {
        await provisionQueue(this.#boss, job);
      }
    } catch (error) {
      await this.#boss.stop({ graceful: false, close: true }).catch(() => {});

      throw error;
    }

    this.#started = true;
    this.#logger.info({ queues: this.#jobs.size }, "job queue started");
  }

  async stop(): Promise<void> {
    if (!this.#started) {
      return;
    }
    this.#started = false;
    await this.#boss.stop({ graceful: true, close: true, timeout: this.#stopTimeoutMs });
  }

  /** Validates `payload` and enqueues it. Resolves to the job id, or `null` when a singleton rule dropped it. */
  async send<T extends object>(
    job: JobDefinition<T>,
    payload: T,
    options: SendJobOptions = {},
  ): Promise<string | null> {
    const registered = this.#registered(job);
    this.#assertStarted();
    const data = parsePayload(registered, payload);
    return this.#boss.send(registered.name, data, toPgBossSendOptions(options));
  }

  /** Enqueues several payloads in one statement. Resolves to the new ids. */
  async sendMany<T extends object>(
    job: JobDefinition<T>,
    payloads: readonly T[],
    options: Pick<SendJobOptions, "transaction"> = {},
  ): Promise<string[]> {
    const registered = this.#registered(job);
    this.#assertStarted();
    assertArgument(
      payloads.length > 0 && payloads.length <= 1_000,
      "sendMany takes 1 to 1000 payloads",
    );
    const jobs = payloads.map((payload) => ({ data: parsePayload(registered, payload) }));
    const ids = await this.#boss.insert(registered.name, jobs, {
      returnId: true,
      ...toPgBossTransactionOptions(options.transaction),
    });
    return ids ?? [];
  }

  /**
   * Starts processing a queue. Each payload is re-validated; one that no longer
   * parses goes straight to the dead-letter queue. Resolves to a worker id
   * (for `boss.offWork`).
   */
  async work<T extends object>(
    job: JobDefinition<T>,
    handler: JobHandler<T>,
    options: WorkJobOptions = {},
  ): Promise<string> {
    const registered = this.#registered(job);
    this.#assertStarted();
    if (this.#role === "producer") {
      throw new InfraError(
        "invalid_state",
        'A producer job queue does not run workers; use role "worker"',
      );
    }
    const settings = toPgBossWorkOptions(options);
    const logger = childLogger(this.#logger, { job: registered.name });

    const workerId = await this.#boss.work<object>(registered.name, settings, async (jobs) => {
      const results: JobResult[] = [];
      for (const raw of jobs) {
        results.push(await executeJob(registered, handler, raw, logger));
      }
      return results;
    });
    logger.info(
      { concurrency: settings.localConcurrency, batchSize: settings.batchSize },
      "worker registered",
    );
    return workerId;
  }

  /** Sends `payload` on a cron schedule. Re-calling with the same job and key replaces the schedule. */
  async schedule<T extends object>(
    job: JobDefinition<T>,
    cron: string,
    payload: T,
    options: ScheduleJobOptions = {},
  ): Promise<void> {
    const registered = this.#registered(job);
    this.#assertStarted();
    const data = parsePayload(registered, payload);
    await this.#boss.schedule(registered.name, cron, data, toPgBossScheduleOptions(options));
  }

  async unschedule<T extends object>(job: JobDefinition<T>, key?: string): Promise<void> {
    const registered = this.#registered(job);
    this.#assertStarted();
    await this.#boss.unschedule(registered.name, key);
  }

  /** Counts for a queue: ready, active, deferred, failed… For dashboards and alerts. */
  async stats<T extends object>(job: JobDefinition<T>): Promise<QueueResult | null> {
    const registered = this.#registered(job);
    this.#assertStarted();
    return this.#boss.getQueue(registered.name);
  }

  healthCheck(): HealthCheck {
    return {
      name: "job-queue",
      critical: true,
      check: async () => {
        if (!this.#started) {
          throw new InfraError("invalid_state", "job queue not started");
        }
        await this.#boss.getDb().executeSql("SELECT 1");
      },
    };
  }

  #registered<T extends object>(job: JobDefinition<T>): JobDefinition<T> {
    const registered = this.#jobs.get(job.name);
    if (!registered) {
      throw new InfraError("unknown_job", `Job "${job.name}" is not registered with this queue`);
    }
    return registered as JobDefinition<T>;
  }

  #assertStarted(): void {
    if (!this.#started) {
      throw new InfraError("invalid_state", "Job queue is not started");
    }
  }
}
