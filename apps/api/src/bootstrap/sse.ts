import type { Config } from "@atlas/config";
import {
  type ConcurrencyLimiter,
  closeRedis,
  connectRedis,
  DEFAULT_SSE_MAX_DURATION_MS,
  MemoryConcurrencyLimiter,
  RedisConcurrencyLimiter,
} from "@atlas/infra";
import { createConfiguredRedisClient } from "../clients/index.js";
import { createSseAdmission, SSE_LEASE_GRACE_MS } from "../http/sse/index.js";

export async function createConfiguredSseAdmission(config: Config, injected?: ConcurrencyLimiter) {
  const leaseTtlMs = DEFAULT_SSE_MAX_DURATION_MS + SSE_LEASE_GRACE_MS;
  let limiter = injected;
  let closeBackend = async (): Promise<void> => {};
  if (!limiter && !config.REDIS_URL) {
    if (config.NODE_ENV === "production")
      throw new Error(
        "Production SSE admission requires REDIS_URL or an injected shared concurrency limiter.",
      );
    limiter = new MemoryConcurrencyLimiter({ leaseTtlMs });
  }
  if (!limiter) {
    const client = await createConfiguredRedisClient(config, { connectionName: "api-sse" });
    const shared = new RedisConcurrencyLimiter({ client, name: "sse", leaseTtlMs });
    let connecting: Promise<void> | undefined;
    limiter = {
      leaseTtlMs,
      async acquire(limits) {
        connecting ??= connectRedis(client).catch((error: unknown) => {
          connecting = undefined;
          throw error;
        });
        await connecting;
        return shared.acquire(limits);
      },
    };
    closeBackend = async () => {
      await connecting?.catch(() => {});
      await closeRedis(client);
    };
  }
  try {
    const admission = createSseAdmission({
      limiter,
      keySecret: Buffer.from(config.API_KEY_PEPPER, "hex"),
      maxPerMerchant: config.API_SSE_MAX_CONNECTIONS_PER_MERCHANT,
      maxPerCredential: config.API_SSE_MAX_CONNECTIONS_PER_CREDENTIAL,
      maxPerCheckout: config.API_SSE_MAX_CONNECTIONS_PER_CHECKOUT,
      maxPerIp: config.API_SSE_MAX_CONNECTIONS_PER_IP,
    });
    let closing: Promise<void> | undefined;
    return {
      admission,
      close() {
        closing ??= (async () => {
          try {
            await admission.close();
          } finally {
            await closeBackend();
          }
        })();
        return closing;
      },
    };
  } catch (error) {
    await closeBackend();
    throw error;
  }
}

export type ManagedSseAdmission = Awaited<ReturnType<typeof createConfiguredSseAdmission>>;
