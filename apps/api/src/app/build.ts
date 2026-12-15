import { getConfig, logRedaction } from "@atlas/config";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify, { type FastifyError } from "fastify";
import { registerDocumentation } from "../documentation/index.js";
import { createSessionCookies } from "../http/index.js";
import { registerMiddleware } from "../middleware/index.js";
import { apiErrorHandler, configureValidation, errorResponse } from "../plugins/index.js";
import { registerAppRoutes, registerBaseRoutes } from "./routes.js";
import { type AppRuntime, createAppRuntime } from "./runtime.js";
import { createAppAccessServices, createAppServices } from "./services.js";
import type { AppOptions } from "./types.js";

export async function buildApp(options: AppOptions = {}) {
  const config = options.config ?? getConfig();
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: logRedaction,
          },
    bodyLimit: 64 * 1024,
    requestTimeout: config.API_REQUEST_TIMEOUT_MS,
    keepAliveTimeout: config.API_KEEP_ALIVE_TIMEOUT_MS,
    maxRequestsPerSocket: config.API_MAX_REQUESTS_PER_SOCKET,
    trustProxy: config.API_TRUSTED_PROXIES.length > 0 ? config.API_TRUSTED_PROXIES : false,
  }).withTypeProvider<ZodTypeProvider>();

  let runtime: AppRuntime | undefined;

  app.addHook("preClose", async () => {
    if (runtime) {
      runtime.readinessState.acceptingWork = false;
      runtime.sse.stop();
    }
  });

  app.addHook("onClose", async () => {
    await runtime?.close();
  });

  try {
    runtime = await createAppRuntime({ ...options, config }, app.log);
    app.decorate("sse", runtime.sse);
    const { db, crypto, jobs, rateLimit, callbackRateLimit, merchantRateLimit, apiKeyRateLimit } =
      runtime;

    configureValidation(app);
    app.setErrorHandler<FastifyError>(apiErrorHandler);
    app.setNotFoundHandler((_request, reply) =>
      reply.code(404).send(errorResponse("not_found", "Route not found")),
    );

    const integrations = options.configureIntegrations?.({ config, db, crypto }) ?? {};

    await jobs.start();
    await app.register(helmet);
    await app.register(cookie);
    const sessionCookies = createSessionCookies(config, app.parseCookie.bind(app));
    await app.register(cors, {
      origin: [config.WEB_ORIGIN],
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
      exposedHeaders: ["Retry-After"],
    });

    await registerDocumentation(app, sessionCookies.name);
    await app.register(sensible);

    const accessServices = await createAppAccessServices(runtime, integrations);

    registerMiddleware(app, {
      db,
      sessions: accessServices.authService,
      sessionCookies,
      apiKeyHasher: crypto.apiKeyHasher,
      rateLimit,
      merchantRateLimit,
      apiKeyRateLimit,
      checkout: {
        authenticate: accessServices.checkoutService.authenticate,
      },
      mcp: runtime.mcp,
    });

    const services = createAppServices(runtime, integrations, accessServices);

    await registerBaseRoutes(app, db, services.healthService);
    await registerAppRoutes(app, services, callbackRateLimit, sessionCookies);

    await app.ready();
    runtime.resourceChanges.start();
    runtime.readinessState.acceptingWork = true;

    return app;
  } catch (error) {
    try {
      await app.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "API startup cleanup failed.");
    }

    throw error;
  }
}
