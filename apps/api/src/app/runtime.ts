import { getCheckoutConfig, getConfig, getPaymentLinksConfig } from "@software/config";
import { createDatabase } from "@software/db";
import {
  createApiJobQueue,
  createConfiguredAuthRateLimiter,
  createConfiguredCache,
  createConfiguredCallbackRateLimiter,
} from "../bootstrap/index.js";
import { createRateLimitMiddleware } from "../middleware/index.js";
import { createAuthEmailScheduler } from "../modules/auth/index.js";
import { createConfiguredApiCrypto } from "../modules/crypto/index.js";
import type { AppOptions } from "./types.js";

export async function createAppRuntime(options: AppOptions) {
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

  const managedCache = await createConfiguredCache(config);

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

    async close(): Promise<void> {
      try {
        await Promise.all([
          authEmails.close(),
          jobs.stop(),
          authRateLimiter.close(),
          callbackRateLimiter.close(),
          managedCache.close(),
        ]);
      } finally {
        crypto.fieldEncryptor.clearCache();

        if (!options.db) {
          await db.destroy();
        }
      }
    },
  };
}

export type AppRuntime = Awaited<ReturnType<typeof createAppRuntime>>;
