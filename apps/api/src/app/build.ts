import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { logRedaction } from "@software/config";
import Fastify, { type FastifyError } from "fastify";
import { registerDocumentation } from "../documentation/index.js";
import { registerMiddleware } from "../middleware/index.js";
import { apiErrorHandler, configureValidation, errorResponse } from "../plugins/index.js";
import { registerAppRoutes, registerBaseRoutes } from "./routes.js";
import { createAppRuntime } from "./runtime.js";
import { createAppAccessServices, createAppServices } from "./services.js";
import type { AppOptions } from "./types.js";

export async function buildApp(options: AppOptions = {}) {
  const runtime = await createAppRuntime(options);
  const { config, db, crypto, jobs, rateLimit, callbackRateLimit } = runtime;
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: logRedaction,
          },
    bodyLimit: 64 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  configureValidation(app);

  app.addHook("onClose", async () => {
    await runtime.close();
  });

  app.setErrorHandler<FastifyError>(apiErrorHandler);

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorResponse("not_found", "Route not found")),
  );

  try {
    const integrations = options.configureIntegrations?.({ config, db, crypto }) ?? {};
    await jobs.start();
    await app.register(helmet);
    await app.register(cors, {
      origin: config.WEB_ORIGIN,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      credentials: false,
    });

    await registerDocumentation(app);
    await app.register(sensible);

    const accessServices = await createAppAccessServices(runtime, integrations);
    registerMiddleware(app, {
      db,
      sessions: accessServices.authService,
      apiKeyHasher: crypto.apiKeyHasher,
      rateLimit,
      checkout: { authenticate: accessServices.checkoutService.authenticate },
    });
    await registerBaseRoutes(app, db);

    const services = createAppServices(runtime, integrations, accessServices);
    await registerAppRoutes(app, services, callbackRateLimit);

    await app.ready();
    runtime.resourceChanges.start();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
