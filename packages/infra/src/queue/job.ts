import {
  assertArgument,
  assertNonNegativeInteger,
  assertPositiveInteger,
  InfraError,
} from "../shared/errors.js";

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
   * re-validates what it reads. Plug in TypeBox (`Value.Parse(schema, data)`),
   * Zod (`schema.parse`) or a hand-written guard.
   *
   * Keep payloads to identifiers (`{ deliveryId }`), not copies of rows:
   * the worker reloads the row, so it always acts on current state, and no
   * personal data is duplicated into the jobs table.
   */
  readonly parse: (data: unknown) => T;
  readonly queue?: QueueSettings;
}

const JOB_NAME = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
export const DEAD_LETTER_SUFFIX = ".dead";

export function defineJob<T extends object>(input: DefineJobInput<T>): JobDefinition<T> {
  assertArgument(
    JOB_NAME.test(input.name) && input.name.length <= 100,
    `Invalid job name "${input.name}": use lowercase words separated by dots or hyphens`,
  );
  assertArgument(
    !input.name.endsWith(DEAD_LETTER_SUFFIX),
    `Job names may not end with "${DEAD_LETTER_SUFFIX}"`,
  );
  assertArgument(typeof input.parse === "function", "parse must be a function");

  const settings = input.queue ?? {};
  const queue = {
    policy: settings.policy ?? "standard",
    retryLimit: settings.retryLimit ?? 5,
    retryDelaySeconds: settings.retryDelaySeconds ?? 10,
    retryBackoff: settings.retryBackoff ?? true,
    retryDelayMaxSeconds: settings.retryDelayMaxSeconds ?? 3_600,
    expireInSeconds: settings.expireInSeconds ?? 300,
    retentionSeconds: settings.retentionSeconds ?? 1_209_600,
    deleteAfterSeconds: settings.deleteAfterSeconds ?? 604_800,
    deadLetter: settings.deadLetter ?? true,
    notify: settings.notify ?? true,
    ...(settings.warningQueueSize !== undefined
      ? { warningQueueSize: settings.warningQueueSize }
      : {}),
  } satisfies JobDefinition<T>["queue"];

  assertNonNegativeInteger(queue.retryLimit, "retryLimit");
  assertNonNegativeInteger(queue.retryDelaySeconds, "retryDelaySeconds");
  assertPositiveInteger(queue.retryDelayMaxSeconds, "retryDelayMaxSeconds");
  assertPositiveInteger(queue.expireInSeconds, "expireInSeconds");
  assertPositiveInteger(queue.retentionSeconds, "retentionSeconds");
  assertNonNegativeInteger(queue.deleteAfterSeconds, "deleteAfterSeconds");
  if (queue.warningQueueSize !== undefined) {
    assertPositiveInteger(queue.warningQueueSize, "warningQueueSize");
  }

  return Object.freeze({
    name: input.name,
    parse: input.parse,
    queue: Object.freeze(queue),
    deadLetterName: queue.deadLetter ? `${input.name}${DEAD_LETTER_SUFFIX}` : null,
  });
}

/** Runs `parse`, turning any failure into `InfraError("job_payload_invalid")`. */
export function parsePayload<T extends object>(job: JobDefinition<T>, data: unknown): T {
  try {
    return job.parse(data);
  } catch (error) {
    throw new InfraError("job_payload_invalid", `Invalid payload for job "${job.name}"`, {
      cause: error,
    });
  }
}
