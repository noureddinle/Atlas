import { setTimeout as delay } from "node:timers/promises";
import type { DatabaseConfig } from "@software/config";
import { checkDatabaseConnection } from "@software/db";
import { errorFields, InfraError, type Logger } from "@software/infra";

const startupTimeoutMs = 120_000;
const retryDelayMs = 2_000;

export async function waitForWorkerDatabase({
  config,
  logger,
  signal,
}: {
  config: DatabaseConfig;
  logger: Logger;
  signal: AbortSignal;
}): Promise<void> {
  const timeout = new AbortController();
  const timer = setTimeout(() => {
    timeout.abort(new InfraError("timeout", "Worker database startup timed out."));
  }, startupTimeoutMs);
  const startupSignal = AbortSignal.any([signal, timeout.signal]);

  try {
    for (let attempt = 1; ; attempt += 1) {
      startupSignal.throwIfAborted();
      try {
        await checkDatabaseConnection(config, startupSignal);
        return;
      } catch (error) {
        startupSignal.throwIfAborted();
        const code: unknown =
          error instanceof Error
            ? Object.getOwnPropertyDescriptor(error, "code")?.value
            : undefined;
        // Credentials, database selection and access grants require configuration changes.
        if (
          typeof code === "string" &&
          (code.startsWith("28") || code === "3D000" || code === "42501")
        ) {
          throw error;
        }
        logger.warn(
          { ...errorFields(error), attempt, retry_in_ms: retryDelayMs },
          "Waiting for worker database",
        );
        await delay(retryDelayMs, undefined, { signal: startupSignal });
      }
    }
  } finally {
    clearTimeout(timer);
  }
}
