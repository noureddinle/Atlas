import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import {
  type CheckoutConfig,
  type Config,
  getCheckoutConfig,
  getConfig,
  getPaymentLinksConfig,
  logRedaction,
  type PaymentLinksConfig,
} from "@software/config";
import { PasswordHasher } from "@software/crypto";
import { createDatabase, type DatabaseClient } from "@software/db";
import { processPaymentCallbacksJob, type RateLimiter } from "@software/infra";
import { AppError } from "@software/shared";
import Fastify, { type FastifyError } from "fastify";
import {
  type ApiIntegrationOptions,
  type ApiRuntime,
  createApiJobQueue,
  createCallbackGatewayResolver,
  createConfiguredAssistantService,
  createConfiguredAuthRateLimiter,
  createConfiguredCallbackRateLimiter,
  createConfiguredCheckoutService,
  createConfiguredPaymentLinkReturnUrls,
  createConfiguredPaymentLinksService,
  createConfiguredPaymentsService,
  createConfiguredPayoutsService,
  createConfiguredRefundsService,
  createConfiguredVerificationsService,
} from "./bootstrap/index.js";
import { registerDocumentation } from "./documentation/index.js";
import { createRateLimitMiddleware, registerMiddleware } from "./middleware/index.js";
import { accountsRoutes, createAccountsService } from "./modules/accounts/index.js";
import { apiKeysRoutes, createApiKeysService } from "./modules/api-keys/index.js";
import { assistantRoutes } from "./modules/assistant/index.js";
import { auditLogsRoutes, createAuditLogsService } from "./modules/audit-logs/index.js";
import { authRoutes, createAuthEmailScheduler, createAuthService } from "./modules/auth/index.js";
import {
  createPaymentCallbacksService,
  paymentCallbacksRoutes,
} from "./modules/callbacks/index.js";
import { checkoutRoutes } from "./modules/checkout/index.js";
import { createConfiguredApiCrypto } from "./modules/crypto/index.js";
import { createCustomersService, customersRoutes } from "./modules/customers/index.js";
import { createLedgerService, ledgerRoutes } from "./modules/ledger/index.js";
import { createMembershipsService, membershipsRoutes } from "./modules/memberships/index.js";
import {
  createMerchantCheckoutOriginsService,
  merchantCheckoutOriginsRoutes,
} from "./modules/merchant-checkout-origins/index.js";
import { createMerchantsService, merchantsRoutes } from "./modules/merchants/index.js";
import { paymentLinksRoutes } from "./modules/payment-links/index.js";
import { paymentsRoutes } from "./modules/payments/index.js";
import { payoutsRoutes } from "./modules/payouts/index.js";
import { refundsRoutes } from "./modules/refunds/index.js";
import { createSessionsService, sessionsRoutes } from "./modules/sessions/index.js";
import { createSettlementsService, settlementsRoutes } from "./modules/settlements/index.js";
import { createUsersService, usersRoutes } from "./modules/users/index.js";
import { verificationsRoutes } from "./modules/verifications/index.js";
import { createWalletsService, walletsRoutes } from "./modules/wallets/index.js";
import { createWebhooksService, webhooksRoutes } from "./modules/webhooks/index.js";
import { apiErrorHandler, configureValidation, errorResponse } from "./plugins/index.js";
import { echoRoutes, healthRoutes } from "./routes/index.js";

export interface AppOptions {
  config?: Config;
  checkoutConfig?: CheckoutConfig;
  paymentLinksConfig?: PaymentLinksConfig;
  configureIntegrations?(runtime: ApiRuntime): ApiIntegrationOptions;
  db?: DatabaseClient;
  logger?: boolean;
  authRateLimiter?: RateLimiter;
  callbackRateLimiter?: RateLimiter;
}

export async function buildApp(options: AppOptions = {}) {
  const config = options.config ?? getConfig();
  const checkoutConfig = options.checkoutConfig ?? getCheckoutConfig();
  const paymentLinksConfig = options.paymentLinksConfig ?? getPaymentLinksConfig();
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

    const authService = await createAuthService({
      db,
      passwords: new PasswordHasher(),
      emails: authEmails,
    });

    const checkoutService = createConfiguredCheckoutService({
      db,
      crypto,
      config: checkoutConfig,
      ...integrations.checkout,
      resolvePaymentLinkReturnUrls:
        integrations.paymentLinks?.resolveReturnUrls ??
        createConfiguredPaymentLinkReturnUrls(paymentLinksConfig),
    });

    registerMiddleware(app, {
      db,
      sessions: authService,
      apiKeyHasher: crypto.apiKeyHasher,
      rateLimit,
      checkout: { authenticate: checkoutService.authenticate },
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
    const accountsService = createAccountsService({ db, encryptor: crypto.fieldEncryptor });
    const paymentsService = createConfiguredPaymentsService({ db, queue: jobs });
    const payoutsService = createConfiguredPayoutsService({
      db,
      queue: jobs,
      ...integrations.payouts,
    });
    const verificationsService = createConfiguredVerificationsService({
      db,
      queue: jobs,
      ...integrations.verifications,
    });
    const paymentLinksService = createConfiguredPaymentLinksService({
      db,
      config: paymentLinksConfig,
      checkout: checkoutService,
    });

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
    await app.register(accountsRoutes, { service: accountsService });
    await app.register(paymentsRoutes, { service: paymentsService });
    await app.register(payoutsRoutes, { service: payoutsService });
    await app.register(verificationsRoutes, { service: verificationsService });
    await app.register(checkoutRoutes, { service: checkoutService });
    await app.register(paymentLinksRoutes, { service: paymentLinksService });

    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
