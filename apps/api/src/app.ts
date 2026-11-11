import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { type Config, getConfig, logRedaction } from "@software/config";
import { PasswordHasher } from "@software/crypto";
import { createDatabase, type DatabaseClient } from "@software/db";
import {
  processPaymentCallbacksJob,
  type RateLimiter,
} from "@software/infra";
import Fastify, { type FastifyError } from "fastify";
import { registerDocumentation } from "./documentation/register.js";
import { createRateLimitMiddleware, registerMiddleware } from "./middleware/index.js";
import { apiKeysRoutes } from "./modules/api-keys/routes.js";
import { createApiKeysService } from "./modules/api-keys/service.js";
import { createAuthEmailScheduler } from "./modules/auth/email.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { createConfiguredApiCrypto } from "./modules/crypto/index.js";
import { membershipsRoutes } from "./modules/memberships/routes.js";
import { createMembershipsService } from "./modules/memberships/service.js";
import { merchantsRoutes } from "./modules/merchants/routes.js";
import { createMerchantsService } from "./modules/merchants/service.js";
import { sessionsRoutes } from "./modules/sessions/routes.js";
import { createSessionsService } from "./modules/sessions/service.js";
import { usersRoutes } from "./modules/users/routes.js";
import { createUsersService } from "./modules/users/service.js";
import { apiErrorHandler, errorResponse } from "./plugins/errors.js";
import { configureValidation } from "./plugins/validation.js";
import { echoRoutes } from "./routes/echo.js";
import { healthRoutes } from "./routes/health.js";
import { createCallbackGatewayResolver } from "./bootstrap/callbacks.js";
import {
  createConfiguredAuthRateLimiter,
  createConfiguredCallbackRateLimiter,
} from "./bootstrap/rate-limit.js";
import { paymentCallbacksRoutes } from "./modules/callbacks/routes.js";
import { createPaymentCallbacksService } from "./modules/callbacks/service.js";
import { AppError } from "@software/shared";
import { createApiJobQueue } from "./bootstrap/jobs.js";
import { createConfiguredAssistantService } from "./bootstrap/assistant.js";
import { assistantRoutes } from "./modules/assistant/routes.js";
import {
  createCustomersService,
  customersRoutes,
} from "./modules/customers/index.js";

interface AppOptions {
  config?: Config;
  db?: DatabaseClient;
  logger?: boolean;
  authRateLimiter?: RateLimiter;
  callbackRateLimiter?: RateLimiter;
}

export async function buildApp(options: AppOptions = {}) {
  const config = options.config ?? getConfig();
  const authRateLimiter = options.authRateLimiter
    ? { limiter: options.authRateLimiter, async close(): Promise<void> {} }
    : await createConfiguredAuthRateLimiter(config);
  const callbackRateLimiter = options.callbackRateLimiter
    ? { limiter: options.callbackRateLimiter, async close(): Promise<void> {} }
    : await createConfiguredCallbackRateLimiter(config);
  const rateLimit = createRateLimitMiddleware({
    limiter: authRateLimiter.limiter,
    keySecret: Buffer.from(config.API_KEY_PEPPER, "hex"),
  });
  const callbackRateLimit = createRateLimitMiddleware({
    limiter: callbackRateLimiter.limiter,
    keySecret: Buffer.from(config.API_KEY_PEPPER, "hex"),
  });
  const crypto = createConfiguredApiCrypto(config);
  const db = options.db ?? createDatabase(config);
  const jobs = createApiJobQueue(config);
  const authEmails = createAuthEmailScheduler({
    config,
    encryption: crypto.fieldEncryptor,
    queue: jobs,
  });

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
    try {
      await Promise.all([
        authEmails.close(),
        jobs.stop(),
        authRateLimiter.close(),
        callbackRateLimiter.close(),
      ]);
    } finally {
      crypto.fieldEncryptor.clearCache();

      if (!options.db) {
        await db.destroy();
      }
    }
  });

  app.setErrorHandler<FastifyError>(apiErrorHandler);

  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorResponse("not_found", "Route not found")),
  );

  try {
    await jobs.start();
    await app.register(helmet);
    await app.register(cors, {
      origin: config.WEB_ORIGIN,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      credentials: false,
    });

    await registerDocumentation(app);
    await app.register(sensible);

    const authService = await createAuthService({
      db,
      passwords: new PasswordHasher(),
      emails: authEmails,
    });

    registerMiddleware(app, {
      db,
      sessions: authService,
      apiKeyHasher: crypto.apiKeyHasher,
      rateLimit,
    });
    await app.register(healthRoutes, { db });
    await app.register(echoRoutes);

    const usersService = createUsersService({ db });
    const sessionsService = createSessionsService({ db });
    const merchantsService = createMerchantsService({ db });
    const membershipsService = createMembershipsService({ db });
    const apiKeysService = createApiKeysService({ db, crypto });
    const callbacksService = createPaymentCallbacksService({
      db,
      resolveGateway: createCallbackGatewayResolver({ db, config }),

      enqueueProcessing: async (trx) => {
        const jobId = await jobs.send(
          processPaymentCallbacksJob,
          { version: 1 },
          { transaction: trx },
        );

        if (jobId === null) {
          throw new AppError(
            "service_unavailable",
            "Callback processing is unavailable.",
          );
        }
      },
    });
    const assistantService = createConfiguredAssistantService({
      db,
      config,
    });
    const customersService = createCustomersService({ db, crypto });

    await app.register(authRoutes, {
      service: authService,
    });

    await app.register(usersRoutes, {
      service: usersService,
    });

    await app.register(sessionsRoutes, {
      service: sessionsService,
    });

    await app.register(merchantsRoutes, {
      service: merchantsService,
    });

    await app.register(membershipsRoutes, {
      service: membershipsService,
    });

    await app.register(apiKeysRoutes, {
      service: apiKeysService,
    });

    await app.register(paymentCallbacksRoutes, {
      service: callbacksService,
      rateLimit: callbackRateLimit,
    });
    await app.register(assistantRoutes, {
      service: assistantService,
    });
    await app.register(customersRoutes, {
      service: customersService,
    });

    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
