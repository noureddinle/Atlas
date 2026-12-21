import {
  getCheckoutConfig,
  getConfig,
  getDocumentsConfig,
  getPaymentLinksConfig,
} from "@atlas/config";
import { createDatabase } from "@atlas/db";
import { createDocumentsClient, type Logger, noopLogger } from "@atlas/infra";
import {
  createApiJobQueue,
  createConfiguredApiCrypto,
  createConfiguredApiKeyRateLimiter,
  createConfiguredAuthRateLimiter,
  createConfiguredCache,
  createConfiguredCallbackRateLimiter,
  createConfiguredChatProgress,
  createConfiguredMerchantRateLimiter,
  createConfiguredResourceChanges,
  createConfiguredSseAdmission,
  type ManagedCache,
  type ManagedChatProgress,
  type ManagedResourceChanges,
  type ManagedSseAdmission,
} from "../bootstrap/index.js";
import {
  createApiEmailPublisher,
  createConfiguredKeyProvider,
  createConfiguredStorage,
} from "../clients/index.js";
import { createMcpResource } from "../http/index.js";
import { createRateLimitMiddleware } from "../middleware/index.js";
import { createAuthEmailScheduler } from "../modules/auth/index.js";
import type { AppOptions } from "./types.js";

type ManagedRateLimiter = Awaited<ReturnType<typeof createConfiguredMerchantRateLimiter>>;

export async function createAppRuntime(options: AppOptions, logger: Logger = noopLogger) {
  const config = options.config ?? getConfig();
  const checkoutConfig = options.checkoutConfig ?? getCheckoutConfig();
  const paymentLinksConfig = options.paymentLinksConfig ?? getPaymentLinksConfig();
  const mcp = createMcpResource(checkoutConfig.API_PUBLIC_ORIGIN);
  const keySecret = Buffer.from(config.API_KEY_PEPPER, "hex");
  const documentsConfig = getDocumentsConfig();
  const embeddingModel = documentsConfig?.INTELLIGENCE_EMBEDDING_MODEL;
  const documentIndexingEnabled = documentsConfig !== undefined;
  const documentEmbeddings =
    documentsConfig && embeddingModel
      ? {
          model: embeddingModel,
          client: createDocumentsClient({
            baseUrl: documentsConfig.INTELLIGENCE_SERVICE_URL,
            internalSecret: documentsConfig.INTELLIGENCE_SERVICE_SECRET,
          }),
        }
      : undefined;

  const authRateLimiter = options.authRateLimiter
    ? { limiter: options.authRateLimiter, async close(): Promise<void> {} }
    : await createConfiguredAuthRateLimiter(config);

  const callbackRateLimiter = options.callbackRateLimiter
    ? { limiter: options.callbackRateLimiter, async close(): Promise<void> {} }
    : await createConfiguredCallbackRateLimiter(config);

  const rateLimit = createRateLimitMiddleware({
    limiter: authRateLimiter.limiter,
    keySecret,
  });

  const callbackRateLimit = createRateLimitMiddleware({
    limiter: callbackRateLimiter.limiter,
    keySecret,
  });

  const keyProvider = createConfiguredKeyProvider(config);
  const crypto = createConfiguredApiCrypto(config, keyProvider);
  const db = options.db ?? createDatabase(config);
  const jobs = createApiJobQueue(config);
  const readinessState = { acceptingWork: false };

  const emailPublisher = createApiEmailPublisher({
    encryption: crypto.fieldEncryptor,
    queue: jobs,
  });

  const authEmails = createAuthEmailScheduler({
    config,
    publisher: emailPublisher,
  });

  let merchantRateLimiter: ManagedRateLimiter | undefined;
  let apiKeyRateLimiter: ManagedRateLimiter | undefined;
  let managedSse: ManagedSseAdmission | undefined;
  let managedCache: ManagedCache | undefined;
  let managedChatProgress: ManagedChatProgress | undefined;
  let managedResourceChanges: ManagedResourceChanges | undefined;
  let storage = options.storage;
  const ownsStorage = storage === undefined;
  let closing: Promise<void> | undefined;

  function close(): Promise<void> {
    readinessState.acceptingWork = false;

    closing ??= (async () => {
      try {
        const releases = [
          () => emailPublisher.close(),
          () => jobs.stop(),
          () => {
            if (ownsStorage) storage?.close();
          },
          () => authRateLimiter.close(),
          () => callbackRateLimiter.close(),
          () => merchantRateLimiter?.close(),
          () => apiKeyRateLimiter?.close(),
          () => managedSse?.close(),
          () => managedCache?.close(),
          () => managedChatProgress?.close(),
          () => managedResourceChanges?.close(),
        ];

        const results = await Promise.allSettled(
          releases.map((release) => Promise.resolve().then(release)),
        );

        const failures = results.filter(
          (result): result is PromiseRejectedResult => result.status === "rejected",
        );

        if (failures.length > 0) {
          throw new AggregateError(
            failures.map((failure) => failure.reason),
            "API runtime cleanup failed.",
          );
        }
      } finally {
        try {
          crypto.fieldEncryptor.clearCache();
          keyProvider.close?.();
        } finally {
          if (!options.db) await db.destroy();
        }
      }
    })();

    return closing;
  }

  try {
    storage ??= createConfiguredStorage();
    merchantRateLimiter = options.merchantRateLimiter
      ? {
          limiter: options.merchantRateLimiter,
          async close(): Promise<void> {},
        }
      : await createConfiguredMerchantRateLimiter(config);

    apiKeyRateLimiter = options.apiKeyRateLimiter
      ? {
          limiter: options.apiKeyRateLimiter,
          async close(): Promise<void> {},
        }
      : await createConfiguredApiKeyRateLimiter(config);

    const merchantRateLimit = createRateLimitMiddleware({
      limiter: merchantRateLimiter.limiter,
      keySecret,
    });

    const apiKeyRateLimit = createRateLimitMiddleware({
      limiter: apiKeyRateLimiter.limiter,
      keySecret,
    });

    managedSse = await createConfiguredSseAdmission(config, options.sseLimiter);
    managedResourceChanges = await createConfiguredResourceChanges(config, logger);
    managedCache = await createConfiguredCache(config);
    managedChatProgress = await createConfiguredChatProgress(config, crypto.fieldEncryptor);

    return {
      config,
      checkoutConfig,
      paymentLinksConfig,
      mcp,
      documentIndexingEnabled,
      documentEmbeddings,
      db,
      crypto,
      storage,
      jobs,
      authEmails,
      emailPublisher,
      rateLimit,
      callbackRateLimit,
      merchantRateLimit,
      apiKeyRateLimit,
      sse: managedSse.admission,
      cache: managedCache.cache,
      chatProgress: managedChatProgress.store,
      resourceChanges: managedResourceChanges,
      readinessState,
      close,
    };
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "API runtime initialization failed.");
    }

    throw error;
  }
}

export type AppRuntime = Awaited<ReturnType<typeof createAppRuntime>>;
