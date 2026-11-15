import { getCheckoutConfig, getConfig, getPaymentLinksConfig } from "@software/config";
import { type Logger, noopLogger } from "@software/infra";
import { createDatabase } from "@software/db";
import {
  createApiJobQueue,
  createConfiguredApiCrypto,
  createConfiguredAssistantProgress,
  createConfiguredAuthRateLimiter,
  createConfiguredCache,
  createConfiguredCallbackRateLimiter,
  createConfiguredResourceChanges,
  type ManagedAssistantProgress,
  type ManagedCache,
  type ManagedResourceChanges,
} from "../bootstrap/index.js";
import { createApiEmailPublisher } from "../clients/index.js";
import { createRateLimitMiddleware } from "../middleware/index.js";
import { createAuthEmailScheduler } from "../modules/auth/index.js";
import type { AppOptions } from "./types.js";

export async function createAppRuntime(
  options: AppOptions,
  looger: Logger = noopLogger,
) {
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

  const emailPublisher = createApiEmailPublisher({
    encryption: crypto.fieldEncryptor,
    queue: jobs,
  });
  const authEmails = createAuthEmailScheduler({ config, publisher: emailPublisher });

  let managedCache: ManagedCache | undefined;
  let managedAssistantProgress: ManagedAssistantProgress | undefined;
  let managedResourceChanges: ManagedResourceChanges | undefined;
  let closing: Promise<void> | undefined;

  function close(): Promise<void> {
    closing ??= (async () => {
      try {
        const releases = [
          () => emailPublisher.close(),
          () => jobs.stop(),
          () => authRateLimiter.close(),
          () => callbackRateLimiter.close(),
          () => managedCache?.close(),
          () => managedAssistantProgress?.close(),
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
        } finally {
          if (!options.db) await db.destroy();
        }
      }
    })();

    return closing;
  }

  try {
    managedResourceChanges = await createConfiguredResourceChanges(
      config,
      looger
    );
    managedCache = await createConfiguredCache(config);
    managedAssistantProgress = await createConfiguredAssistantProgress(
      config,
      crypto.fieldEncryptor,
    );
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "API runtime initialization failed.");
    }
    throw error;
  }

  return {
    config,
    checkoutConfig,
    paymentLinksConfig,
    db,
    crypto,
    jobs,
    authEmails,
    rateLimit,
    callbackRateLimit,
    cache: managedCache.cache,
    assistantProgress: managedAssistantProgress.store,
    resourceChanges: managedResourceChanges,
    close,
  };
}

export type AppRuntime = Awaited<ReturnType<typeof createAppRuntime>>;
