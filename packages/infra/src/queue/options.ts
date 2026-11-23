import {
  type ConstructorOptions,
  fromKysely,
  type KyselyTransactionLike,
  type ScheduleOptions,
  type SendOptions,
} from "pg-boss";
import { assertArgument, assertPositiveInteger } from "../shared/errors.js";
import type {
  AnyJob,
  JobQueueOptions,
  ScheduleJobOptions,
  SendJobOptions,
  WorkJobOptions,
} from "./types.js";

export function toPgBossConstructorOptions(options: JobQueueOptions): ConstructorOptions {
  const maxConnections = options.maxConnections ?? 5;
  assertPositiveInteger(maxConnections, "maxConnections");

  const bossOptions = { ...options.bossOptions };
  const databaseRole = options.databaseRole;
  let connectionString = options.connectionString;

  if (databaseRole !== undefined) {
    assertArgument(
      /^[a-z_][a-z0-9_]{0,62}$/.test(databaseRole),
      "databaseRole must be a lowercase PostgreSQL role name of 1–63 characters",
    );
    assertArgument(
      URL.canParse(connectionString),
      "A PostgreSQL URL is required when databaseRole is configured",
    );

    const url = new URL(connectionString);
    assertArgument(
      url.protocol === "postgres:" || url.protocol === "postgresql:",
      "A PostgreSQL URL is required when databaseRole is configured",
    );

    const startupOptions = url.searchParams.get("options") ?? bossOptions.options ?? "";
    const roleOptions = `${startupOptions} -c role=${databaseRole}`.trim();

    url.searchParams.set("options", roleOptions);
    connectionString = url.toString();

    bossOptions.options = roleOptions;
    bossOptions.createSchema = false;
  }

  return {
    ...bossOptions,
    connectionString,
    schema: options.schema ?? "pgboss",
    max: maxConnections,
    useListenNotify: options.listenNotify ?? true,
    ...(options.applicationName
      ? {
          application_name: options.applicationName,
          instanceName: options.applicationName,
        }
      : {}),
    ...(options.role === "producer" ? { supervise: false, schedule: false } : {}),
  };
}

export function toQueueSettings(job: AnyJob) {
  const settings = job.queue;
  return {
    retryLimit: settings.retryLimit,
    retryDelay: settings.retryDelaySeconds,
    retryBackoff: settings.retryBackoff,
    // pg-boss only accepts a cap together with backoff.
    ...(settings.retryBackoff ? { retryDelayMax: settings.retryDelayMaxSeconds } : {}),
    expireInSeconds: settings.expireInSeconds,
    retentionSeconds: settings.retentionSeconds,
    deleteAfterSeconds: settings.deleteAfterSeconds,
    notify: settings.notify,
    ...(job.deadLetterName ? { deadLetter: job.deadLetterName } : {}),
    ...(settings.warningQueueSize !== undefined
      ? { warningQueueSize: settings.warningQueueSize }
      : {}),
  };
}

export function toPgBossTransactionOptions(
  transaction?: KyselyTransactionLike,
): Pick<SendOptions, "db"> {
  return transaction ? { db: fromKysely(transaction) } : {};
}

export function toPgBossSendOptions(options: SendJobOptions): SendOptions {
  if (options.singletonNextSlot === true) {
    assertArgument(
      options.singletonSeconds !== undefined,
      "singletonNextSlot requires singletonSeconds",
    );
    assertPositiveInteger(options.singletonSeconds, "singletonSeconds");
  }

  const send: SendOptions = toPgBossTransactionOptions(options.transaction);

  if (options.singletonKey !== undefined) {
    send.singletonKey = options.singletonKey;
  }

  if (options.singletonSeconds !== undefined) {
    send.singletonSeconds = options.singletonSeconds;
  }

  if (options.singletonNextSlot !== undefined) {
    send.singletonNextSlot = options.singletonNextSlot;
  }

  if (options.startAfter !== undefined) send.startAfter = options.startAfter;
  if (options.priority !== undefined) send.priority = options.priority;
  if (options.id !== undefined) send.id = options.id;

  return send;
}

export function toPgBossWorkOptions(options: WorkJobOptions) {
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
  return {
    perJobResults: true as const,
    batchSize,
    localConcurrency: concurrency,
    pollingIntervalSeconds,
    notifyPollingIntervalSeconds,
  };
}

export function toPgBossScheduleOptions(options: ScheduleJobOptions): ScheduleOptions {
  return {
    tz: options.timezone ?? "UTC",
    missed: options.catchUpMissed ? "once" : "skip",
    ...(options.key ? { key: options.key } : {}),
  };
}
