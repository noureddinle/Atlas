import {
  type ConstructorOptions,
  fromKysely,
  type Job,
  type JobResult,
  type KyselyTransactionLike,
  PgBoss,
  type QueueResult,
  type SendOptions,
  type UpdateQueueOptions,
} from "pg-boss";
import type { HealthCheck } from "../health/health.js";
import {
  assertArgument,
  assertPositiveInteger,
  InfraError,
  isPermanentJobError,
} from "../shared/errors.js";
import {
  childLogger,
  errorDiagnostic,
  errorFields,
  type Logger,
  noopLogger,
} from "../shared/logger.js";
import { type JobDefinition, parsePayload } from "./job.js";

// biome-ignore lint/suspicious/noExplicitAny: a registry holds definitions of every payload type.
type AnyJob = JobDefinition<any>;

export interface JobQueueOptions {
  connectionString: string;
  /** Every job this process sends or works. Unlisted jobs are rejected, so nothing reaches an unprovisioned queue. */
  jobs: readonly AnyJob[];
  /**
   * `producer` (the API) only sends: no supervision, no cron processing.
   * `worker` also runs maintenance, monitoring and schedules. Both install and
   * migrate the pg-boss schema on start; pg-boss serialises that with an
   * advisory lock, so concurrent boots are safe.
   * @default "worker"
   */
  role?: "producer" | "worker";
  /** Postgres schema that holds the job tables. @default "pgboss" */
  schema?: string;
  /** Shown in `pg_stat_activity` and pg-boss's instance registry. */
  applicationName?: string;
  /** Pool size for pg-boss's own connections. @default 5 */
  maxConnections?: number;
  /**
   * Hold one connection for LISTEN/NOTIFY so workers wake as soon as a job is
   * sent. Does not work through PgBouncer in transaction mode; polling remains
   * the fallback either way. @default true
   */
  listenNotify?: boolean;
  /** Budget handed to pg-boss for draining active jobs on stop. @default 8000 */
  stopTimeoutMs?: number;
  /** Any other pg-boss constructor option. Values set above take precedence. */
  bossOptions?: Omit<ConstructorOptions, "connectionString" | "schema" | "max" | "db">;
  logger?: Logger;
}

export interface SendJobOptions {
  /**
   * Insert the job inside this Kysely transaction: it exists only if the
   * transaction commits. Use it when the job must follow a business write
   * (refund created → job to submit it) without a separate outbox row.
   */
  transaction?: KyselyTransactionLike;
  /** With `singleton`/`stately` policies, or `singletonSeconds`, a duplicate key is not inserted. */
  singletonKey?: string;
  singletonSeconds?: number;
  /** A Date, an ISO string, or a delay in seconds. */
  startAfter?: Date | string | number;
  priority?: number;
  id?: string;
}

export interface JobContext {
  readonly id: string;
  /** 0 on the first attempt, then 1, 2, … */
  readonly attempt: number;
  /** Aborts when the job expires or the worker stops. Pass it to fetch, queries, etc. */
  readonly signal: AbortSignal;
  readonly logger: Logger;
}

export type JobHandler<T extends object> = (payload: T, context: JobContext) => Promise<void>;

export interface WorkJobOptions {
  /** Parallel handlers for this queue in this process. @default 1 */
  concurrency?: number;
  /** Jobs fetched per poll; each runs in turn. @default 1 */
  batchSize?: number;
  /** Polling when NOTIFY is unavailable. @default 2 */
  pollingIntervalSeconds?: number;
  /**
   * Polling while NOTIFY is active. NOTIFY only fires when a job is created,
   * so retries and `startAfter` jobs are picked up by this poll: it bounds
   * how late a retry starts. pg-boss defaults it to 30s; we use 5s.
   * @default 5
   */
  notifyPollingIntervalSeconds?: number;
}

export interface ScheduleJobOptions {
  /** IANA zone the cron expression is read in. @default "UTC" */
  timezone?: string;
  /** Distinguishes several schedules of the same job. */
  key?: string;
  /** Send one catch-up job for occurrences missed while no instance ran. @default false */
  catchUpMissed?: boolean;
}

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
    const maxConnections = options.maxConnections ?? 5;
    assertPositiveInteger(maxConnections, "maxConnections");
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

    const producer = this.#role === "producer";
    this.#boss = new PgBoss({
      ...options.bossOptions,
      connectionString: options.connectionString,
      schema: options.schema ?? "pgboss",
      max: maxConnections,
      useListenNotify: options.listenNotify ?? true,
      ...(options.applicationName
        ? { application_name: options.applicationName, instanceName: options.applicationName }
        : {}),
      ...(producer ? { supervise: false, schedule: false } : {}),
    });
    this.#boss.on("error", (error) => {
      this.#logger.error(errorFields(error), "pg-boss error");
    });
    this.#boss.on("warning", (warning) => {
      this.#logger.warn(errorFields(warning), "pg-boss warning");
    });
  }

  /** The underlying pg-boss instance, for anything this wrapper does not cover (redrive, stats, flows). */
  get boss(): PgBoss {
    return this.#boss;
  }

  async start(): Promise<void> {
    if (this.#started) {
      throw new InfraError("invalid_state", "Job queue already started");
    }
    await this.#boss.start({ attempts: 3 });
    try {
      for (const job of this.#jobs.values()) {
        await this.#provision(job);
      }
    } catch (error) {
      // The application may only stop resources that started; close our pool ourselves.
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
    return this.#boss.send(registered.name, data, toSendOptions(options));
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
      ...(options.transaction ? { db: fromKysely(options.transaction) } : {}),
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
    const concurrency = options.concurrency ?? 1;
    const batchSize = options.batchSize ?? 1;
    const pollingIntervalSeconds = options.pollingIntervalSeconds ?? 2;
    const notifyPollingIntervalSeconds = options.notifyPollingIntervalSeconds ?? 5;
    assertPositiveInteger(concurrency, "concurrency");
    assertPositiveInteger(batchSize, "batchSize");
    assertArgument(pollingIntervalSeconds >= 0.5, "pollingIntervalSeconds must be >= 0.5");
    assertArgument(
      notifyPollingIntervalSeconds >= 0.5,
      "notifyPollingIntervalSeconds must be >= 0.5",
    );
    const logger = childLogger(this.#logger, { job: registered.name });

    const workerId = await this.#boss.work<object>(
      registered.name,
      {
        perJobResults: true,
        batchSize,
        localConcurrency: concurrency,
        pollingIntervalSeconds,
        notifyPollingIntervalSeconds,
      },
      async (jobs) => {
        const results: JobResult[] = [];
        for (const raw of jobs) {
          results.push(await runOne(registered, handler, raw, logger));
        }
        return results;
      },
    );
    logger.info({ concurrency, batchSize }, "worker registered");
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
    await this.#boss.schedule(registered.name, cron, data, {
      tz: options.timezone ?? "UTC",
      missed: options.catchUpMissed ? "once" : "skip",
      ...(options.key ? { key: options.key } : {}),
    });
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

  async #provision(job: AnyJob): Promise<void> {
    const q = job.queue;
    if (job.deadLetterName) {
      // Dead jobs are kept longer than live ones: they are evidence for an incident review.
      await this.#boss.createQueue(job.deadLetterName, {
        policy: "standard",
        retryLimit: 0,
        deleteAfterSeconds: 30 * 24 * 3_600,
        retentionSeconds: 30 * 24 * 3_600,
        notify: false,
      });
    }
    await this.#boss.createQueue(job.name, {
      policy: q.policy,
      ...mutableSettings(job),
    });

    // createQueue never changes an existing queue: push current settings, and
    // refuse to run if the policy, which pg-boss cannot change, has drifted.
    const update: UpdateQueueOptions = {
      ...mutableSettings(job),
      deadLetter: job.deadLetterName,
      ...(q.retryBackoff ? {} : { retryDelayMax: null }),
    };
    await this.#boss.updateQueue(job.name, update);
    const existing = await this.#boss.getQueue(job.name);
    if (existing && existing.policy !== q.policy) {
      throw new InfraError(
        "invalid_state",
        `Queue "${job.name}" exists with policy "${existing.policy}" but is defined as "${q.policy}". ` +
          "pg-boss cannot change a policy: drain and delete the queue, or define a new job name.",
      );
    }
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

function mutableSettings(job: AnyJob) {
  const q = job.queue;
  return {
    retryLimit: q.retryLimit,
    retryDelay: q.retryDelaySeconds,
    retryBackoff: q.retryBackoff,
    // pg-boss only accepts a cap together with backoff.
    ...(q.retryBackoff ? { retryDelayMax: q.retryDelayMaxSeconds } : {}),
    expireInSeconds: q.expireInSeconds,
    retentionSeconds: q.retentionSeconds,
    deleteAfterSeconds: q.deleteAfterSeconds,
    notify: q.notify,
    ...(job.deadLetterName ? { deadLetter: job.deadLetterName } : {}),
    ...(q.warningQueueSize !== undefined ? { warningQueueSize: q.warningQueueSize } : {}),
  };
}

function toSendOptions(options: SendJobOptions): SendOptions {
  const send: SendOptions = {};
  if (options.transaction) send.db = fromKysely(options.transaction);
  if (options.singletonKey !== undefined) send.singletonKey = options.singletonKey;
  if (options.singletonSeconds !== undefined) send.singletonSeconds = options.singletonSeconds;
  if (options.startAfter !== undefined) send.startAfter = options.startAfter;
  if (options.priority !== undefined) send.priority = options.priority;
  if (options.id !== undefined) send.id = options.id;
  return send;
}

async function runOne<T extends object>(
  job: JobDefinition<T>,
  handler: JobHandler<T>,
  raw: Job<object>,
  parentLogger: Logger,
): Promise<JobResult> {
  const logger = childLogger(parentLogger, { jobId: raw.id, attempt: raw.retryCount });
  let payload: T;
  try {
    payload = parsePayload(job, raw.data);
  } catch (error) {
    logger.error(errorFields(error), "job payload invalid, dead-lettering");
    return { id: raw.id, status: "deadletter", output: { error: errorDiagnostic(error) } };
  }
  const startedAt = Date.now();
  try {
    await handler(payload, { id: raw.id, attempt: raw.retryCount, signal: raw.signal, logger });
    logger.debug({ durationMs: Date.now() - startedAt }, "job completed");
    return { id: raw.id, status: "completed" };
  } catch (error) {
    if (isPermanentJobError(error)) {
      logger.warn(
        { durationMs: Date.now() - startedAt, ...errorFields(error) },
        "job failed permanently",
      );
      return { id: raw.id, status: "deadletter", output: { error: errorDiagnostic(error) } };
    }
    logger.error(
      { durationMs: Date.now() - startedAt, ...errorFields(error) },
      "job failed, will retry",
    );
    return { id: raw.id, status: "failed", output: { error: errorDiagnostic(error) } };
  }
}
