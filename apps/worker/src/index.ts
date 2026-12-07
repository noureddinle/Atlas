import { getConfig, logRedaction } from "@atlas/config";
import { errorFields } from "@atlas/infra";
import pino from "pino";
import { createWorkerApp } from "./app.js";
import { configureSimulatorProcessing } from "./bootstrap/simulator/index.js";

const config = getConfig();

const logger = pino({
  level: config.LOG_LEVEL,
  redact: logRedaction,
});

// Partner processing stays disabled unless the local simulator is explicitly selected.
const configureProcessing = configureSimulatorProcessing();

const app = createWorkerApp({
  config,
  logger,
  ...(configureProcessing
    ? {
        configureProcessing,
        emailTransport: {
          async send(_message, { idempotencyKey, signal }) {
            signal?.throwIfAborted();
            return idempotencyKey;
          },
        },
      }
    : {}),
});

let shutdownTask: Promise<void> | undefined;

function shutdown(): Promise<void> {
  shutdownTask ??= (async () => {
    logger.info("Worker stopping");

    try {
      await app.stop();
      logger.info("Worker stopped");
    } catch (error) {
      process.exitCode = 1;
      logger.error(errorFields(error), "Worker shutdown failed");
    }
  })();

  return shutdownTask;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown();
  });
}

try {
  await app.start();
} catch (error) {
  if (!shutdownTask) {
    process.exitCode = 1;
    logger.fatal(errorFields(error), "Worker failed to start");
  }

  await shutdown();
}
