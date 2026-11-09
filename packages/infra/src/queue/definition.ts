import {
  assertArgument,
  assertNonNegativeInteger,
  assertPositiveInteger,
  InfraError,
} from "../shared/errors.js";
import type { DefineJobInput, JobDefinition } from "./types.js";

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
