import type { DatabaseClient } from "@atlas/db";
import type { FastifyInstance } from "fastify";
import type { SessionCookies } from "../http/index.js";
import type { RateLimitMiddleware } from "../middleware/index.js";
import { accountsRoutes } from "../modules/accounts/index.js";
import { apiKeysRoutes } from "../modules/api-keys/index.js";
import { accountApplicationsRoutes } from "../modules/applications/index.js";
import { auditLogsRoutes } from "../modules/audit-logs/index.js";
import { authRoutes } from "../modules/auth/index.js";
import { paymentCallbacksRoutes } from "../modules/callbacks/index.js";
import { chatRoutes } from "../modules/chat/index.js";
import { checkoutRoutes } from "../modules/checkout/index.js";
import { customersRoutes } from "../modules/customers/index.js";
import { earmarksRoutes } from "../modules/earmarks/index.js";
import { echoRoutes } from "../modules/echo/index.js";
import { type HealthService, healthRoutes } from "../modules/health/index.js";
import { invoicesRoutes } from "../modules/invoices/index.js";
import { ledgerRoutes } from "../modules/ledger/index.js";
import { mcpRoutes } from "../modules/mcp/index.js";
import { membershipsRoutes } from "../modules/memberships/index.js";
import { merchantsRoutes } from "../modules/merchants/index.js";
import { oauthRoutes } from "../modules/oauth/index.js";
import { paymentLinksRoutes } from "../modules/payment-links/index.js";
import { paymentsRoutes } from "../modules/payments/index.js";
import { payoutsRoutes } from "../modules/payouts/index.js";
import { plansRoutes } from "../modules/plans/index.js";
import { pricesRoutes } from "../modules/prices/index.js";
import { productsRoutes } from "../modules/products/index.js";
import { recipientsRoutes } from "../modules/recipients/index.js";
import { refundsRoutes } from "../modules/refunds/index.js";
import { moneyRulesRoutes } from "../modules/rules/index.js";
import { sessionsRoutes } from "../modules/sessions/index.js";
import { settlementsRoutes } from "../modules/settlements/index.js";
import { storageRoutes } from "../modules/storage/index.js";
import { subscriptionsRoutes } from "../modules/subscriptions/index.js";
import { taxRatesRoutes } from "../modules/tax-rates/index.js";
import { transactionsRoutes } from "../modules/transactions/index.js";
import { transfersRoutes } from "../modules/transfers/index.js";
import { usersRoutes } from "../modules/users/index.js";
import {
  verificationCasesRoutes,
  verificationsRoutes,
  verificationWebhookRoutes,
} from "../modules/verifications/index.js";
import { walletsRoutes } from "../modules/wallets/index.js";
import { webhooksRoutes } from "../modules/webhooks/index.js";
import type { AppServices } from "./services.js";

export async function registerBaseRoutes(
  app: FastifyInstance,
  db: DatabaseClient,
  healthService: HealthService,
): Promise<void> {
  await app.register(healthRoutes, { db, service: healthService });
  await app.register(echoRoutes);
}

export async function registerAppRoutes(
  app: FastifyInstance,
  services: AppServices,
  callbackRateLimit: RateLimitMiddleware,
  sessionCookies?: SessionCookies,
): Promise<void> {
  await app.register(authRoutes, {
    service: services.authService,
    ...(sessionCookies ? { sessionCookies } : {}),
  });
  await app.register(transactionsRoutes, {
    service: services.transactionsService,
  });
  await app.register(usersRoutes, { service: services.usersService });
  await app.register(sessionsRoutes, { service: services.sessionsService });
  await app.register(merchantsRoutes, { service: services.merchantsService });
  await app.register(membershipsRoutes, { service: services.membershipsService });
  await app.register(apiKeysRoutes, { service: services.apiKeysService });
  await app.register(paymentCallbacksRoutes, {
    service: services.callbacksService,
    rateLimit: callbackRateLimit,
  });
  await app.register(chatRoutes, {
    service: services.chatService,
    worker: services.chatWorker,
  });
  await app.register(customersRoutes, { service: services.customersService });
  await app.register(productsRoutes, { service: services.productsService });
  await app.register(plansRoutes, { service: services.plansService });
  await app.register(pricesRoutes, { service: services.pricesService });
  await app.register(invoicesRoutes, { service: services.invoicesService });
  await app.register(subscriptionsRoutes, { service: services.subscriptionsService });
  await app.register(walletsRoutes, { service: services.walletsService });
  await app.register(ledgerRoutes, { service: services.ledgerService });
  await app.register(settlementsRoutes, { service: services.settlementsService });
  await app.register(auditLogsRoutes, { service: services.auditLogsService });
  await app.register(webhooksRoutes, { service: services.webhooksService });
  await app.register(refundsRoutes, { service: services.refundsService });
  await app.register(accountsRoutes, { service: services.accountsService });
  await app.register(transfersRoutes, { service: services.transfersService });
  await app.register(accountApplicationsRoutes, { service: services.accountApplicationsService });
  await app.register(recipientsRoutes, { service: services.recipientsService });
  await app.register(paymentsRoutes, { service: services.paymentsService });
  await app.register(payoutsRoutes, { service: services.payoutsService });
  await app.register(verificationsRoutes, { service: services.verificationsService });
  await app.register(verificationCasesRoutes, { service: services.verificationCasesService });
  await app.register(verificationWebhookRoutes, {
    service: services.verificationCasesService,
    rateLimit: callbackRateLimit,
  });
  await app.register(checkoutRoutes, { service: services.checkoutService });
  await app.register(paymentLinksRoutes, { service: services.paymentLinksService });
  await app.register(taxRatesRoutes, { service: services.taxRatesService });
  await app.register(storageRoutes, {
    service: services.storageService,
  });
  await app.register(earmarksRoutes, {
    service: services.earmarksService,
  });
  await app.register(moneyRulesRoutes, {
    service: services.moneyRulesService,
  });
  await app.register(mcpRoutes, { service: services.mcpService });
  await app.register(oauthRoutes, {
    service: services.oauthService,
    rateLimit: callbackRateLimit,
  });
}
