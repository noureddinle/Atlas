import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import {
  type Config,
  getConfig,
  logRedaction,
} from "@software/config";
import { PasswordHasher } from "@software/crypto";
import {
  createDatabase,
  type DatabaseClient,
} from "@software/db";
import Fastify, { type FastifyError } from "fastify";
import { registerDocumentation } from "./documentation/register.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { usersRoutes } from "./modules/users/routes.js";
import { createUsersService } from "./modules/users/service.js";
import { sessionsRoutes } from "./modules/sessions/routes.js";
import { createSessionsService } from "./modules/sessions/service.js";
import {
  apiErrorHandler,
  errorResponse,
} from "./plugins/errors.js";
import { configureValidation } from "./plugins/validation.js";
import { echoRoutes } from "./routes/echo.js";
import { healthRoutes } from "./routes/health.js";
import { merchantsRoutes } from "./modules/merchants/routes.js";
import { createMerchantsService } from "./modules/merchants/service.js";
import { membershipsRoutes } from "./modules/memberships/routes.js";
import { createMembershipsService } from "./modules/memberships/service.js";
import { apiKeysRoutes } from "./modules/api-keys/routes.js";
import { createApiKeysService } from "./modules/api-keys/service.js";
import { createConfiguredApiCrypto } from "./modules/crypto/index.js";

interface AppOptions {
  config?: Config;
  db?: DatabaseClient;
  logger?: boolean;
}

export async function buildApp(options: AppOptions = {}) {
  const config = options.config ?? getConfig();
  const crypto = createConfiguredApiCrypto(config);
  const db = options.db ?? createDatabase(config);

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

  if (!options.db) {
    app.addHook("onClose", async () => {
      crypto.fieldEncryptor.clearCache();

      if (!options.db) {
        await db.destroy();
      }
    });
  }

  app.setErrorHandler<FastifyError>(apiErrorHandler);

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(
      errorResponse("not_found", "Route not found"),
    ),
  );

  try {
    await app.register(helmet);

    await app.register(cors, {
      origin: config.WEB_ORIGIN,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      credentials: false,
    });

    await registerDocumentation(app);
    await app.register(sensible);
    await app.register(healthRoutes, { db });
    await app.register(echoRoutes);

    const authService = await createAuthService({
      db,
      passwords: new PasswordHasher(),
    });

    const usersService = createUsersService({ db });
    const sessionsService = createSessionsService({ db });
    const merchantsService = createMerchantsService({ db });
    const membershipsService = createMembershipsService({ db });
    const apiKeysService = createApiKeysService({ db, crypto });

    await app.register(authRoutes, {
      service: authService,
    });

    await app.register(usersRoutes, {
      service: usersService,
      auth: authService,
    });

    await app.register(sessionsRoutes, {
      service: sessionsService,
      auth: authService,
    });

    await app.register(merchantsRoutes, {
      service: merchantsService,
      auth: authService,
    });

    await app.register(membershipsRoutes, {
      service: membershipsService,
      auth: authService,
    });

    await app.register(apiKeysRoutes, {
      service: apiKeysService,
      auth: authService,
    });

    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}