import { logRedaction, type WebhooksConfig } from "@atlas/config";
import { createDatabase, type DatabaseClient } from "@atlas/db";
import Fastify, { type FastifyError } from "fastify";
import { createConfiguredPushAuthenticator } from "../clients/index.js";
import {
  createEventFanOutService,
  fanOutRoutes,
  type PushAuthenticator,
} from "../modules/fan-out/index.js";
import { createHealthService, healthRoutes } from "../modules/health/index.js";

export interface AppOptions {
  config: WebhooksConfig;
  db?: DatabaseClient;
  authenticator?: PushAuthenticator;
  logger?: boolean;
}

export async function buildApp({
  config,
  db: injectedDb,
  authenticator = createConfiguredPushAuthenticator(config),
  logger = true,
}: AppOptions) {
  const app = Fastify({
    logger: logger ? { level: config.LOG_LEVEL, redact: logRedaction } : false,
  });
  const db = injectedDb ?? createDatabase(config);
  const state = { acceptingWork: false };

  app.addHook("preClose", async () => {
    state.acceptingWork = false;
  });

  app.addHook("onClose", async () => {
    if (!injectedDb) await db.destroy();
  });

  // Pub/Sub reads only the status code, so no error detail ever leaves the service.
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const statusCode =
      error.statusCode !== undefined && error.statusCode < 500 ? error.statusCode : 500;

    if (statusCode === 500) request.log.error({ err: error }, "Request failed");

    return reply.code(statusCode).send();
  });

  try {
    await app.register(healthRoutes, { service: createHealthService({ db, state }) });
    await app.register(fanOutRoutes, {
      authenticator,
      service: createEventFanOutService({ db }),
    });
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
