import type { Job, JobResult } from "pg-boss";
import { isPermanentJobError } from "../shared/errors.js";
import { childLogger, errorDiagnostic, errorFields, type Logger } from "../shared/logger.js";
import { parsePayload } from "./definition.js";
import type { JobDefinition, JobHandler } from "./types.js";

export async function executeJob<T extends object>(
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
