import { PasswordHasher } from "@atlas/crypto";
import {
  deleteStorageObjectJob,
  indexDocumentJob,
  processPaymentCallbacksJob,
  processVerificationCaseJob,
  relayOutboxJob,
} from "@atlas/infra";
import {
  type ApiIntegrationOptions,
  createCallbackGatewayResolver,
  createConfiguredAccountApplicationsService,
  createConfiguredAccountsService,
  createConfiguredChatService,
  createConfiguredCheckoutService,
  createConfiguredPaymentLinkReturnUrls,
  createConfiguredPaymentLinksService,
  createConfiguredPaymentsService,
  createConfiguredPayoutsService,
  createConfiguredRefundsService,
  createConfiguredTransfersService,
  createConfiguredVerificationsService,
  createRecipientAddedNotifier,
  createTransferProcessing,
  sendInTransaction,
} from "../bootstrap/index.js";
import { createConfiguredVerificationProvider } from "../clients/index.js";
import { createApiKeysService } from "../modules/api-keys/index.js";
import { createAuditLogsService } from "../modules/audit-logs/index.js";
import { createAuthService } from "../modules/auth/index.js";
import { createPaymentCallbacksService } from "../modules/callbacks/index.js";
import { createCustomersService } from "../modules/customers/index.js";
import { createEarmarksService } from "../modules/earmarks/index.js";
import { createHealthService } from "../modules/health/index.js";
import { createInvoicesService } from "../modules/invoices/index.js";
import { createLedgerService } from "../modules/ledger/index.js";
import { createMcpService } from "../modules/mcp/index.js";
import { createMembershipsService } from "../modules/memberships/index.js";
import { createMerchantsService } from "../modules/merchants/index.js";
import { createOauthService } from "../modules/oauth/index.js";
import type { PayoutsService } from "../modules/payouts/index.js";
import { createPlansService } from "../modules/plans/index.js";
import { createPricesService } from "../modules/prices/index.js";
import { createProductsService } from "../modules/products/index.js";
import { createRecipientsService } from "../modules/recipients/index.js";
import { createMoneyRulesService } from "../modules/rules/index.js";
import { createSessionsService } from "../modules/sessions/index.js";
import { createSettlementsService } from "../modules/settlements/index.js";
import { createStorageService } from "../modules/storage/index.js";
import { createSubscriptionsService } from "../modules/subscriptions/index.js";
import { createTaxRatesService } from "../modules/tax-rates/index.js";
import { createTransactionsService } from "../modules/transactions/index.js";
import { createUsersService } from "../modules/users/index.js";
import { createVerificationCasesService } from "../modules/verifications/index.js";
import { createWalletsService } from "../modules/wallets/index.js";
import { createWebhooksService } from "../modules/webhooks/index.js";
import type { AppRuntime } from "./runtime.js";

export async function createAppAccessServices(
  {
    config,
    db,
    crypto,
    authEmails,
    checkoutConfig,
    paymentLinksConfig,
    resourceChanges,
    jobs,
  }: AppRuntime,
  integrations: ApiIntegrationOptions,
) {
  const authService = await createAuthService({
    db,
    passwords: new PasswordHasher(),
    emails: authEmails,
    idleTtlSeconds: config.AUTH_SESSION_IDLE_TTL_SECONDS,
    absoluteTtlSeconds: config.AUTH_SESSION_ABSOLUTE_TTL_SECONDS,
  });

  const checkoutService = createConfiguredCheckoutService({
    db,
    crypto,
    config: checkoutConfig,
    ...integrations.checkout,
    changes: resourceChanges.source,
    resolvePaymentLinkReturnUrls:
      integrations.paymentLinks?.resolveReturnUrls ??
      createConfiguredPaymentLinkReturnUrls(paymentLinksConfig),
    async enqueuePublication(trx) {
      await sendInTransaction(
        jobs,
        trx,
        relayOutboxJob,
        { version: 1 },
        "Checkout event publication is unavailable.",
      );
    },
  });

  return { authService, checkoutService };
}

type AppAccessServices = Awaited<ReturnType<typeof createAppAccessServices>>;

export function createAppServices(
  {
    config,
    db,
    crypto,
    jobs,
    cache,
    paymentLinksConfig,
    chatProgress,
    resourceChanges,
    readinessState,
    storage,
    documentIndexingEnabled,
    documentEmbeddings,
    emailPublisher,
    mcp,
  }: AppRuntime,
  integrations: ApiIntegrationOptions,
  { authService, checkoutService }: AppAccessServices,
) {
  const verificationProvider = createConfiguredVerificationProvider();
  const usersService = createUsersService({ db });
  const sessionsService = createSessionsService({ db });
  const merchantsService = createMerchantsService({
    db,
    ...(verificationProvider ? { verificationProvider } : {}),
  });
  const membershipsService = createMembershipsService({ db });
  const apiKeysService = createApiKeysService({ db, crypto });
  const callbacksService = createPaymentCallbacksService({
    db,
    resolveGateway: createCallbackGatewayResolver({ db, config, ...integrations.callbacks }),

    enqueueProcessing: async (trx) => {
      await sendInTransaction(
        jobs,
        trx,
        processPaymentCallbacksJob,
        { version: 1 },
        "Callback processing is unavailable.",
      );
    },
  });
  const customersService = createCustomersService({ db, crypto });
  const productsService = createProductsService({ db, cache });
  const plansService = createPlansService({ db, cache });
  const pricesService = createPricesService({ db, cache });
  const invoicesService = createInvoicesService({
    db,
    crypto,
    changes: resourceChanges.source,

    async enqueuePublication(trx) {
      await sendInTransaction(
        jobs,
        trx,
        relayOutboxJob,
        { version: 1 },
        "Invoice event publication is unavailable.",
      );
    },
  });
  const subscriptionsService = createSubscriptionsService({
    db,
    changes: resourceChanges.source,
    listInvoices: invoicesService.list,
    async enqueuePublication(trx) {
      await sendInTransaction(
        jobs,
        trx,
        relayOutboxJob,
        { version: 1 },
        "Subscription event publication is unavailable.",
      );
    },
  });
  const walletsService = createWalletsService({ db });
  const ledgerService = createLedgerService({ db });
  const transactionsService = createTransactionsService({
    db,
    changes: resourceChanges.source,
  });
  const settlementsService = createSettlementsService({ db });
  const auditLogsService = createAuditLogsService({ db });
  const webhooksService = createWebhooksService({
    db,
    encryptor: crypto.fieldEncryptor,
  });
  const recipientsService = createRecipientsService({
    db,
    encryptor: crypto.fieldEncryptor,
    responseEncryption: crypto.fieldEncryptor,
    notifyRecipientAdded: createRecipientAddedNotifier({ config, publisher: emailPublisher }),
  });
  const accountsService = createConfiguredAccountsService({ db, queue: jobs });
  const mcpService = createMcpService({ accounts: accountsService, resource: mcp });
  const oauthService = createOauthService({ db, resource: mcp, webOrigin: config.WEB_ORIGIN });
  const accountApplicationsService = createConfiguredAccountApplicationsService({
    db,
    queue: jobs,
    config,
  });
  const paymentsService = createConfiguredPaymentsService({
    db,
    queue: jobs,
    changes: resourceChanges.source,
  });
  const { service: chatService, worker: chatWorker } = createConfiguredChatService({
    db,
    changes: resourceChanges.source,
    config,
    crypto,
    queue: jobs,
    payoutQuotes: {
      quote: (context, query) => payoutsService.quote(context, query),
    },
    ...(chatProgress ? { progress: chatProgress } : {}),
    ...(documentEmbeddings ? { documentEmbeddings } : {}),
  });
  const payoutsService: PayoutsService = createConfiguredPayoutsService({
    db,
    queue: jobs,
    config,
    ...integrations.payouts,
    changes: resourceChanges.source,
    getRunAction: chatService.getRunAction,
  });
  const refundsService = createConfiguredRefundsService({
    db,
    queue: jobs,
    changes: resourceChanges.source,
    getRunAction: chatService.getRunAction,
  });
  const transfersService = createConfiguredTransfersService({
    db,
    queue: jobs,
    getRunAction: chatService.getRunAction,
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
  const taxRatesService = createTaxRatesService({ db, cache });
  const verificationCasesService = createVerificationCasesService({
    db,
    encryption: crypto.fieldEncryptor,
    changes: resourceChanges.source,
    ...(verificationProvider ? { provider: verificationProvider } : {}),
    async enqueue(trx, payload) {
      await sendInTransaction(
        jobs,
        trx,
        processVerificationCaseJob,
        payload,
        "Verification processing is unavailable.",
      );
    },
  });
  const healthService = createHealthService({
    db,
    jobs,
    state: readinessState,
  });
  const storageService = createStorageService({
    db,
    responseEncryption: crypto.fieldEncryptor,
    ...(storage ? { storage } : {}),
    ...(storage && documentIndexingEnabled
      ? {
          enqueueIndexing: (trx, payload) =>
            sendInTransaction(
              jobs,
              trx,
              indexDocumentJob,
              payload,
              "Document indexing could not be scheduled.",
            ),
        }
      : {}),

    async enqueueDeletion(trx, payload) {
      await sendInTransaction(
        jobs,
        trx,
        deleteStorageObjectJob,
        payload,
        "File cleanup could not be scheduled.",
      );
    },
  });
  const earmarksService = createEarmarksService({
    db,
    ...createTransferProcessing({ queue: jobs }),
  });
  const moneyRulesService = createMoneyRulesService({ db });

  return {
    authService,
    usersService,
    sessionsService,
    merchantsService,
    membershipsService,
    apiKeysService,
    callbacksService,
    chatService,
    chatWorker,
    customersService,
    productsService,
    plansService,
    taxRatesService,
    verificationCasesService,
    pricesService,
    invoicesService,
    subscriptionsService,
    walletsService,
    ledgerService,
    transactionsService,
    settlementsService,
    auditLogsService,
    webhooksService,
    refundsService,
    accountsService,
    transfersService,
    accountApplicationsService,
    recipientsService,
    paymentsService,
    payoutsService,
    verificationsService,
    checkoutService,
    paymentLinksService,
    healthService,
    storageService,
    earmarksService,
    moneyRulesService,
    mcpService,
    oauthService,
  };
}

export type AppServices = ReturnType<typeof createAppServices>;
