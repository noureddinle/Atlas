import { getConfig, logRedaction } from "@software/config";
import { PgBoss } from "pg-boss";
import pino from "pino";
import { createAuthEmailWorker } from "./email.js";

const config = getConfig();
const logger = pino({ level: config.LOG_LEVEL, redact: logRedaction });
const boss = new PgBoss({ connectionString: config.DATABASE_URL });
boss.on("error", () => logger.error("Queue error"));
const emailWorker = createAuthEmailWorker(config, logger);
let stopping = false;
let shutdownTask: Promise<void> | undefined;
function shutdown(): Promise<void> {
  if (shutdownTask) return shutdownTask;
  stopping = true;
  logger.info("Worker stopping");
  shutdownTask = Promise.allSettled([
    boss.stop({ graceful: true, timeout: 8000 }),
    emailWorker.stop(),
  ]).then((results) => {
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  });
  return shutdownTask;
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown().catch(() => {
      process.exitCode = 1;
    });
  });
}
try {
  await boss.start();
  if (!stopping) await emailWorker.start();
  // Drain the historical callback queue as well as the current queue name.
  const queues = [
    "process-payment-provider-callback",
    "process-acquirer-callback",
    "deliver-webhook",
    "publish-outbox",
  ];
  for (const name of queues) {
    if (stopping) break;
    await boss.createQueue(name);
    if (stopping) break;
    await boss.work(name, async (jobs) => {
      for (const job of jobs) {
        // TODO: implement this handler before enqueueing real work. Never log job.data.
        logger.info({ queue: name, jobId: job.id }, "Placeholder handler");
      }
    });
  }
  if (!stopping) logger.info("Email worker ready; payment handlers remain placeholders");
} catch {
  if (!stopping) {
    logger.fatal("Worker failed to start");
    process.exitCode = 1;
  }
  await shutdown();
}
