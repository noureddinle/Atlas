import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { type Config, getConfig, logRedaction } from "@software/config";
import { PasswordHasher } from "@software/crypto";
import { createDatabase, type DatabaseClient } from "@software/db";
import { processPaymentCallbacksJob, type RateLimiter } from "@software/infra";
import { AppError } from "@software/shared";
import Fastify, { type FastifyError } from "fastify";
import {
  createApiJobQueue,
  createCallbackGatewayResolver,
  createConfiguredAssistantService,
  createConfiguredAuthRateLimiter,
  createConfiguredCallbackRateLimiter,
  createConfiguredRefundsService,
} from "./bootstrap/index.js";
import { registerDocumentation } from "./documentation/index.js";
import { createRateLimitMiddleware, registerMiddleware } from "./middleware/index.js";
import { apiKeysRoutes, createApiKeysService } from "./modules/api-keys/index.js";
import { assistantRoutes } from "./modules/assistant/index.js";
import { auditLogsRoutes, createAuditLogsService } from "./modules/audit-logs/index.js";
import { authRoutes, createAuthEmailScheduler, createAuthService } from "./modules/auth/index.js";
import {
  createPaymentCallbacksService,
  paymentCallbacksRoutes,
} from "./modules/callbacks/index.js";
import { createConfiguredApiCrypto } from "./modules/crypto/index.js";
import { createCustomersService, customersRoutes } from "./modules/customers/index.js";
import { createLedgerService, ledgerRoutes } from "./modules/ledger/index.js";
import { createMembershipsService, membershipsRoutes } from "./modules/memberships/index.js";
import {
  createMerchantCheckoutOriginsService,
  merchantCheckoutOriginsRoutes,
} from "./modules/merchant-checkout-origins/index.js";
import { createMerchantsService, merchantsRoutes } from "./modules/merchants/index.js";
import { refundsRoutes } from "./modules/refunds/index.js";
import { createSessionsService, sessionsRoutes } from "./modules/sessions/index.js";
import { createSettlementsService, settlementsRoutes } from "./modules/settlements/index.js";
import { createUsersService, usersRoutes } from "./modules/users/index.js";
import { createWalletsService, walletsRoutes } from "./modules/wallets/index.js";
import { createWebhooksService, webhooksRoutes } from "./modules/webhooks/index.js";
import { apiErrorHandler, configureValidation, errorResponse } from "./plugins/index.js";
import { echoRoutes, healthRoutes } from "./routes/index.js";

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
          throw new AppError("service_unavailable", "Callback processing is unavailable.");
        }
      },
    });
    const assistantService = createConfiguredAssistantService({
      db,
      config,
    });
    const customersService = createCustomersService({ db, crypto });
    const merchantCheckoutOriginsService = createMerchantCheckoutOriginsService({ db });
    const walletsService = createWalletsService({ db });
    const ledgerService = createLedgerService({ db });
    const settlementsService = createSettlementsService({ db });
    const auditLogsService = createAuditLogsService({ db });
    const webhooksService = createWebhooksService({
      db,
      encryptor: crypto.fieldEncryptor,
    });
    const refundsService = createConfiguredRefundsService({ db, queue: jobs });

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
    await app.register(merchantCheckoutOriginsRoutes, {
      service: merchantCheckoutOriginsService,
    });
    await app.register(walletsRoutes, {
      service: walletsService,
    });
    await app.register(ledgerRoutes, {
      service: ledgerService,
    });
    await app.register(settlementsRoutes, {
      service: settlementsService,
    });
    await app.register(auditLogsRoutes, {
      service: auditLogsService,
    });
    await app.register(webhooksRoutes, {
      service: webhooksService,
    });
    await app.register(refundsRoutes, {
      service: refundsService,
    });

    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
