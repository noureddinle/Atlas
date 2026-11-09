import type { ConstructorOptions, KyselyTransactionLike } from "pg-boss";
import type { Logger } from "../shared/logger.js";

/** pg-boss queue policies. `singleton`/`stately` dedupe by `singletonKey`; see the pg-boss docs. */
export type QueuePolicy =
  | "standard"
  | "short"
  | "singleton"
  | "stately"
  | "exclusive"
  | "key_strict_fifo";

/**
 * Retry and retention settings for one queue. Applied when the queue is
 * provisioned at start, and re-applied (except `policy` and `partition`, which
 * pg-boss fixes at creation) when they change between deploys.
 */
export interface QueueSettings {
  /** @default "standard" */
  readonly policy?: QueuePolicy;
  /** Retries after the first attempt. @default 5 */
  readonly retryLimit?: number;
  /** @default 10 */
  readonly retryDelaySeconds?: number;
  /** Exponential backoff with jitter from `retryDelaySeconds`. @default true */
  readonly retryBackoff?: boolean;
  /** @default 3600 */
  readonly retryDelayMaxSeconds?: number;
  /** A job active longer than this is failed and retried. Keep it above your worst-case run. @default 300 */
  readonly expireInSeconds?: number;
  /** How long a job may wait in the queue before it is dropped. @default 1209600 (14 days) */
  readonly retentionSeconds?: number;
  /** How long finished jobs stay in the table. @default 604800 (7 days) */
  readonly deleteAfterSeconds?: number;
  /**
   * Copy jobs that exhaust their retries (or throw `PermanentJobError`) into
   * a `<name>.dead` queue for inspection and redrive. @default true
   */
  readonly deadLetter?: boolean;
  /** Wake workers through LISTEN/NOTIFY when a job is sent. @default true */
  readonly notify?: boolean;
  /** pg-boss emits a warning once this many jobs are waiting. */
  readonly warningQueueSize?: number;
}

export interface JobDefinition<T extends object> {
  readonly name: string;
  /** Validates and narrows a payload. Throw on invalid input. */
  readonly parse: (data: unknown) => T;
  readonly queue: Required<Omit<QueueSettings, "warningQueueSize">> &
    Pick<QueueSettings, "warningQueueSize">;
  readonly deadLetterName: string | null;
}

export interface DefineJobInput<T extends object> {
  /** Lowercase dotted name, e.g. `webhooks.deliver`, `payments.expire-sessions`. */
  readonly name: string;
  /**
   * Payload validator. Jobs sit in the database across deploys, so the worker
   * re-validates what it reads. Use a contract schema's parse function or a
   * hand-written guard.
   *
   * Keep payloads to identifiers (`{ deliveryId }`), not copies of rows:
   * the worker reloads the row, so it always acts on current state, and no
   * personal data is duplicated into the jobs table.
   */
  readonly parse: (data: unknown) => T;
  readonly queue?: QueueSettings;
}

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

/** Registry entries only expose parsing output, so every object payload fits. */
export type AnyJob = JobDefinition<object>;
