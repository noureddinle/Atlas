import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { type Config, getConfig } from "@software/config/env";
import { logRedaction } from "@software/config/logging";
import { createDatabase, type Database } from "@software/db/client";
import Fastify, { type FastifyError } from "fastify";
import type { Kysely } from "kysely";
import { registerDocumentation } from "./documentation/register.js";
import { apiErrorHandler, errorResponse } from "./plugins/errors.js";
import { configureValidation } from "./plugins/validation.js";
import { echoRoutes } from "./routes/echo.js";
import { healthRoutes } from "./routes/health.js";

interface AppOptions {
  config?: Config;
  db?: Kysely<Database>;
  logger?: boolean;
}
export async function buildApp(options: AppOptions = {}) {
  const config = options.config ?? getConfig();
  const db = options.db ?? createDatabase(config);
  const app = Fastify({
    logger: options.logger === false ? false : { level: config.LOG_LEVEL, redact: logRedaction },
    bodyLimit: 64 * 1024,
  }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);

  if (!options.db)
    app.addHook("onClose", async () => {
      await db.destroy();
    });
  app.setErrorHandler<FastifyError>(apiErrorHandler);
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorResponse("not_found", "Route not found")),
  );

  try {
    await app.register(helmet);
    await app.register(cors, {
      origin: config.WEB_ORIGIN,
      methods: ["GET", "POST", "OPTIONS"],
      credentials: false,
    });
    await registerDocumentation(app);
    await app.register(sensible);
    await app.register(healthRoutes, { db });
    await app.register(echoRoutes);
    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
