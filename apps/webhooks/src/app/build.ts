import { logRedaction, type WebhooksConfig } from "@atlas/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@atlas/crypto";
import { createDatabase, type DatabaseClient } from "@atlas/db";
import type { EventQueue } from "@atlas/infra";
import Fastify, { type FastifyError } from "fastify";
import { createConfiguredEventQueue, createWebhooksJobQueue } from "../clients/index.js";
import { createEventConsumer, createEventFanOutService } from "../modules/fan-out/index.js";
import { createHealthService, healthRoutes } from "../modules/health/index.js";
import { createDeliveryWake, startJobs, webhooksJobs } from "./jobs.js";

export interface AppOptions {
  config: WebhooksConfig;
  db?: DatabaseClient;
  /** Replaces the queue configured by EVENT_QUEUE_URL. Its owner closes it. */
  eventQueue?: EventQueue;
  logger?: boolean;
}

export async function buildApp({
  config,
  db: injectedDb,
  eventQueue: injectedEventQueue,
  logger = true,
}: AppOptions) {
  const app = Fastify({
    logger: logger ? { level: config.LOG_LEVEL, redact: logRedaction } : false,
  });
  const keyProvider = createConfiguredKeyProvider(config);
  const encryption = new FieldEncryptor({ keyProvider });
  const eventQueue = injectedEventQueue ?? createConfiguredEventQueue(config);
  const db = injectedDb ?? createDatabase(config);
  const queue = createWebhooksJobQueue(config, webhooksJobs, app.log);
  const consumer =
    eventQueue &&
    createEventConsumer({
      queue: eventQueue,
      service: createEventFanOutService({ db, enqueueDeliveries: createDeliveryWake(queue) }),
      logger: app.log,
    });
  const state = { acceptingWork: false };

  app.addHook("preClose", async () => {
    state.acceptingWork = false;
  });

  // Stop receiving first: a fan-out still in progress enqueues jobs. Then stop the jobs: a
  // running delivery still needs its key and its database.
  app.addHook("onClose", async () => {
    try {
      await consumer?.stop();
    } finally {
      try {
        await queue.stop();
      } finally {
        if (!injectedEventQueue) eventQueue?.close();
        encryption.clearCache();
        keyProvider.close?.();
        if (!injectedDb) await db.destroy();
      }
    }
  });

  // No error detail ever leaves the service.
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const statusCode =
      error.statusCode !== undefined && error.statusCode < 500 ? error.statusCode : 500;

    if (statusCode === 500) request.log.error({ err: error }, "Request failed");

    return reply.code(statusCode).send();
  });

  try {
    await app.register(healthRoutes, { service: createHealthService({ db, state }) });
    await queue.start();
    await startJobs(queue, { db, encryption });
    // Fan-out enqueues delivery jobs, so events are received only once the jobs run.
    await consumer?.start();
    await app.ready();
    state.acceptingWork = true;

    return app;
  } catch (error) {
    try {
      await app.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Webhooks startup cleanup failed.");
    }

    throw error;
  }
}

export type WebhooksApp = Awaited<ReturnType<typeof buildApp>>;
