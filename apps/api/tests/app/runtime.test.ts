import { getConfig } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import type { ObjectStorage } from "@atlas/infra";
import type { FastifyReply, FastifyRequest } from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppRuntime } from "../../src/app/runtime.js";

const mocks = vi.hoisted(() => ({
  createDatabase: vi.fn(),
  createCrypto: vi.fn(),
  createKeyProvider: vi.fn(),
  closeKeyProvider: vi.fn(),
  createRuns: vi.fn(),
  createAuthLimiter: vi.fn(),
  createCallbackLimiter: vi.fn(),
  createMerchantLimiter: vi.fn(),
  createApiKeyLimiter: vi.fn(),
  createCache: vi.fn(),
  createProgress: vi.fn(),
  createChanges: vi.fn(),
  createSse: vi.fn(),
  closeSse: vi.fn(),
  createEmailPublisher: vi.fn(),
  createStorage: vi.fn(),
  closeStorage: vi.fn(),
  destroy: vi.fn(),
  clearKeys: vi.fn(),
  stopJobs: vi.fn(),
  closeAuth: vi.fn(),
  closeCallbacks: vi.fn(),
  closeMerchants: vi.fn(),
  closeApiKeys: vi.fn(),
  closeCache: vi.fn(),
  closeProgress: vi.fn(),
  closeChanges: vi.fn(),
  startChanges: vi.fn(),
  subscribeChanges: vi.fn(),
  closeEmail: vi.fn(),
  readProgress: vi.fn(),
}));

vi.mock("@atlas/db", () => ({ createDatabase: mocks.createDatabase }));
vi.mock("../../src/bootstrap/index.js", () => ({
  createConfiguredApiCrypto: mocks.createCrypto,
  createApiJobQueue: mocks.createRuns,
  createConfiguredAuthRateLimiter: mocks.createAuthLimiter,
  createConfiguredCallbackRateLimiter: mocks.createCallbackLimiter,
  createConfiguredMerchantRateLimiter: mocks.createMerchantLimiter,
  createConfiguredApiKeyRateLimiter: mocks.createApiKeyLimiter,
  createConfiguredCache: mocks.createCache,
  createConfiguredChatProgress: mocks.createProgress,
  createConfiguredResourceChanges: mocks.createChanges,
  createConfiguredSseAdmission: mocks.createSse,
}));
vi.mock("../../src/clients/index.js", () => ({
  createApiEmailPublisher: mocks.createEmailPublisher,
  createConfiguredKeyProvider: mocks.createKeyProvider,
  createConfiguredStorage: mocks.createStorage,
}));
vi.mock("../../src/middleware/index.js", async () => {
  const { createRateLimitMiddleware } = await import("../../src/middleware/rate-limit.js");
  return { createRateLimitMiddleware };
});
vi.mock("../../src/modules/auth/index.js", () => ({
  createAuthEmailScheduler: vi.fn(() => ({})),
}));

const options = {
  config: getConfig({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
    AI_SERVICE_URL: "http://localhost:8000",
    AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
    CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
    BLIND_INDEX_KEY: "d".repeat(64),
    ENCRYPTION_KEY: "a".repeat(64),
    CRYPTO_KEY_PROVIDER: "local",
    API_KEY_PEPPER: "b".repeat(64),
    WEB_ORIGIN: "http://localhost:5173",
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
  }),
  checkoutConfig: {
    CHECKOUT_PUBLIC_BASE_URL: "https://checkout.example.invalid/c/",
    API_PUBLIC_ORIGIN: "https://api.example.invalid",
  },
  paymentLinksConfig: {
    PAYMENT_LINK_PUBLIC_BASE_URL: "https://checkout.example.invalid/l/",
  },
};
const progress = { read: mocks.readProgress };
const changes = {
  source: { subscribe: mocks.subscribeChanges },
  start: mocks.startChanges,
  close: mocks.closeChanges,
};
const encryption = { clearCache: mocks.clearKeys };
const keyProvider = { close: mocks.closeKeyProvider };
const database = { destroy: mocks.destroy };
const storage: ObjectStorage = {
  put: vi.fn(),
  get: vi.fn(),
  head: vi.fn(),
  delete: vi.fn(),
  signUpload: vi.fn(),
  signDownload: vi.fn(),
  close: mocks.closeStorage,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.createStorage.mockReturnValue(undefined);
  mocks.closeStorage.mockImplementation(() => {});
  for (const close of [
    mocks.destroy,
    mocks.stopJobs,
    mocks.closeAuth,
    mocks.closeCallbacks,
    mocks.closeMerchants,
    mocks.closeApiKeys,
    mocks.closeSse,
    mocks.closeCache,
    mocks.closeProgress,
    mocks.closeChanges,
    mocks.closeEmail,
  ]) {
    close.mockResolvedValue(undefined);
  }
  mocks.createDatabase.mockReturnValue(database);
  mocks.createKeyProvider.mockReturnValue(keyProvider);
  mocks.createCrypto.mockReturnValue({ fieldEncryptor: encryption });
  mocks.createRuns.mockReturnValue({ stop: mocks.stopJobs });
  mocks.createAuthLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeAuth });
  mocks.createCallbackLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeCallbacks });
  mocks.createMerchantLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeMerchants });
  mocks.createApiKeyLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeApiKeys });
  mocks.createCache.mockResolvedValue({ cache: {}, close: mocks.closeCache });
  mocks.createProgress.mockResolvedValue({ store: progress, close: mocks.closeProgress });
  mocks.createChanges.mockReturnValue(changes);
  mocks.createSse.mockResolvedValue({ admission: {}, close: mocks.closeSse });
  mocks.createEmailPublisher.mockReturnValue({ close: mocks.closeEmail });
});

describe("API runtime resource ownership", () => {
  it("starts with readiness disabled", async () => {
    const runtime = await createAppRuntime(options);
    try {
      expect(runtime.readinessState.acceptingWork).toBe(false);
    } finally {
      await runtime.close();
    }
  });

  it("clears readiness synchronously before closing resources", async () => {
    const runtime = await createAppRuntime(options);
    runtime.readinessState.acceptingWork = true;
    mocks.stopJobs.mockImplementationOnce(async () => {
      expect(runtime.readinessState.acceptingWork).toBe(false);
    });
    const closing = runtime.close();
    expect(runtime.readinessState.acceptingWork).toBe(false);
    await closing;
  });

  it("keeps readiness disabled even when resource cleanup fails", async () => {
    const runtime = await createAppRuntime(options);
    runtime.readinessState.acceptingWork = true;
    mocks.stopJobs.mockRejectedValueOnce(new Error("Queue shutdown failed"));
    await expect(runtime.close()).rejects.toThrow("API runtime cleanup failed.");
    expect(runtime.readinessState.acceptingWork).toBe(false);
  });

  it("exposes managed progress and notifications without reading or starting them", async () => {
    const runtime = await createAppRuntime(options);
    try {
      expect(runtime.chatProgress).toBe(progress);
      expect(mocks.createProgress).toHaveBeenCalledWith(options.config, encryption);
      expect(mocks.readProgress).not.toHaveBeenCalled();
      expect(runtime.resourceChanges).toBe(changes);
      expect(mocks.createChanges.mock.calls[0]?.[0]).toBe(options.config);
      expect(mocks.startChanges).not.toHaveBeenCalled();
      expect(mocks.subscribeChanges).not.toHaveBeenCalled();
    } finally {
      await runtime.close();
    }
    expect(mocks.closeProgress).toHaveBeenCalledTimes(1);
    expect(mocks.closeChanges).toHaveBeenCalledTimes(1);
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });

  it("supports a disabled progress resource", async () => {
    mocks.createProgress.mockResolvedValue({ store: undefined, close: mocks.closeProgress });
    const runtime = await createAppRuntime(options);
    expect(runtime.chatProgress).toBeUndefined();
    await runtime.close();
    expect(mocks.closeProgress).toHaveBeenCalledTimes(1);
  });

  it("leaves an injected database owned by its caller", async () => {
    const runtime = await createAppRuntime({
      ...options,
      db: database as unknown as DatabaseClient,
    });
    await runtime.close();
    expect(mocks.closeProgress).toHaveBeenCalledTimes(1);
    expect(mocks.closeChanges).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).not.toHaveBeenCalled();
  });

  it("closes resources once when shutdown is requested repeatedly", async () => {
    const runtime = await createAppRuntime(options);
    const closing = runtime.close();
    expect(runtime.close()).toBe(closing);
    await closing;
    expect(mocks.closeProgress).toHaveBeenCalledTimes(1);
    expect(mocks.closeChanges).toHaveBeenCalledTimes(1);
    expect(mocks.stopJobs).toHaveBeenCalledTimes(1);
    expect(mocks.closeMerchants).toHaveBeenCalledTimes(1);
    expect(mocks.closeApiKeys).toHaveBeenCalledTimes(1);
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.closeKeyProvider).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });

  it("encrypts with the configured key provider and releases it after the cached keys", async () => {
    const runtime = await createAppRuntime(options);
    expect(mocks.createKeyProvider).toHaveBeenCalledWith(options.config);
    expect(mocks.createCrypto).toHaveBeenCalledWith(options.config, keyProvider);

    await runtime.close();

    const [cleared] = mocks.clearKeys.mock.invocationCallOrder;
    const [released] = mocks.closeKeyProvider.mock.invocationCallOrder;
    const [destroyed] = mocks.destroy.mock.invocationCallOrder;
    expect(cleared).toBeLessThan(released ?? 0);
    expect(released).toBeLessThan(destroyed ?? 0);
  });

  it.each([
    ["progress", mocks.closeProgress],
    ["notifications", mocks.closeChanges],
    ["merchant limiter", mocks.closeMerchants],
    ["API-key limiter", mocks.closeApiKeys],
    ["SSE admission", mocks.closeSse],
  ] as const)(
    "waits for %s cleanup before clearing keys even when another close fails",
    async (_name, dispose) => {
      let release = () => {};
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      dispose.mockReturnValue(pending);
      const failure = new Error("Synthetic queue shutdown failure");
      mocks.stopJobs.mockRejectedValue(failure);
      const runtime = await createAppRuntime(options);
      const closing = runtime.close();
      const outcome = closing.catch((error: unknown) => error);

      try {
        await vi.waitFor(() => expect(dispose).toHaveBeenCalledTimes(1));
        expect(mocks.clearKeys).not.toHaveBeenCalled();
        expect(mocks.destroy).not.toHaveBeenCalled();
      } finally {
        release();
      }

      const error = await outcome;
      expect(error).toBeInstanceOf(AggregateError);
      expect((error as AggregateError).errors).toContain(failure);
      expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
      expect(mocks.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it("releases acquired resources when progress initialization fails", async () => {
    const failure = new Error("Synthetic progress setup failure");
    mocks.createProgress.mockRejectedValue(failure);
    await expect(createAppRuntime(options)).rejects.toBe(failure);
    expect(mocks.closeChanges).toHaveBeenCalledTimes(1);
    expect(mocks.closeCache).toHaveBeenCalledTimes(1);
    expect(mocks.stopJobs).toHaveBeenCalledTimes(1);
    expect(mocks.closeEmail).toHaveBeenCalledTimes(1);
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.closeKeyProvider).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });

  it("cleans up previously acquired resources when notification construction fails", async () => {
    const failure = new Error("Synthetic notification setup failure");
    mocks.createChanges.mockImplementation(() => {
      throw failure;
    });
    await expect(createAppRuntime(options)).rejects.toBe(failure);
    expect(mocks.closeChanges).not.toHaveBeenCalled();
    expect(mocks.createCache).not.toHaveBeenCalled();
    expect(mocks.stopJobs).toHaveBeenCalledTimes(1);
    expect(mocks.closeEmail).toHaveBeenCalledTimes(1);
    expect(mocks.closeAuth).toHaveBeenCalledTimes(1);
    expect(mocks.closeCallbacks).toHaveBeenCalledTimes(1);
    expect(mocks.closeMerchants).toHaveBeenCalledTimes(1);
    expect(mocks.closeApiKeys).toHaveBeenCalledTimes(1);
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});

describe("identity limiter runtime ownership", () => {
  it("binds the injected limiters to their corresponding middleware and leaves them owned by the caller", async () => {
    const result = { allowed: true, remaining: 10, retryAfterMs: 0, resetAfterMs: 0 };
    const merchant = { consume: vi.fn(async (_key: string) => result), close: vi.fn() };
    const apiKey = { consume: vi.fn(async (_key: string) => result), close: vi.fn() };
    const runtime = await createAppRuntime({
      ...options,
      merchantRateLimiter: merchant,
      apiKeyRateLimiter: apiKey,
    });
    const request = {
      auth: {
        merchant: { merchantId: "00000000-0000-4000-8000-000000000001" },
        principal: {
          kind: "api_key",
          apiKey: { id: "00000000-0000-4000-8000-000000000002" },
        },
      },
    } as unknown as FastifyRequest;
    const reply = { header: vi.fn() } as unknown as FastifyReply;

    try {
      await runtime.merchantRateLimit(request, reply, { bucket: "api", subject: "merchant" });
      await runtime.apiKeyRateLimit(request, reply, { bucket: "api", subject: "api_key" });
      expect(merchant.consume).toHaveBeenCalledTimes(1);
      expect(merchant.consume.mock.calls[0]?.[0]).toMatch(/^api:merchant:/);
      expect(apiKey.consume).toHaveBeenCalledTimes(1);
      expect(apiKey.consume.mock.calls[0]?.[0]).toMatch(/^api:api_key:/);
      expect(mocks.createMerchantLimiter).not.toHaveBeenCalled();
      expect(mocks.createApiKeyLimiter).not.toHaveBeenCalled();
    } finally {
      await runtime.close();
    }
    expect(merchant.close).not.toHaveBeenCalled();
    expect(apiKey.close).not.toHaveBeenCalled();
  });

  it.each(["merchant", "api_key"] as const)(
    "cleans acquired resources when the %s limiter fails to initialize",
    async (subject) => {
      const failure = new Error("Synthetic limiter setup failure");
      const factory =
        subject === "merchant" ? mocks.createMerchantLimiter : mocks.createApiKeyLimiter;
      factory.mockRejectedValueOnce(failure);

      await expect(createAppRuntime(options)).rejects.toBe(failure);
      expect(mocks.closeAuth).toHaveBeenCalledTimes(1);
      expect(mocks.closeCallbacks).toHaveBeenCalledTimes(1);
      expect(mocks.stopJobs).toHaveBeenCalledTimes(1);
      expect(mocks.closeEmail).toHaveBeenCalledTimes(1);
      expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
      expect(mocks.destroy).toHaveBeenCalledTimes(1);
      expect(mocks.createChanges).not.toHaveBeenCalled();
      expect(mocks.closeApiKeys).not.toHaveBeenCalled();
      if (subject === "merchant") {
        expect(mocks.createApiKeyLimiter).not.toHaveBeenCalled();
        expect(mocks.closeMerchants).not.toHaveBeenCalled();
      } else {
        expect(mocks.closeMerchants).toHaveBeenCalledTimes(1);
      }
    },
  );

  it.each(["merchant", "api_key"] as const)(
    "continues cleanup when the %s limiter fails to close",
    async (subject) => {
      const failure = new Error("Synthetic limiter shutdown failure");
      const dispose = subject === "merchant" ? mocks.closeMerchants : mocks.closeApiKeys;
      dispose.mockRejectedValueOnce(failure);
      const runtime = await createAppRuntime(options);

      await expect(runtime.close()).rejects.toMatchObject({ errors: [failure] });
      expect(mocks.closeMerchants).toHaveBeenCalledTimes(1);
      expect(mocks.closeApiKeys).toHaveBeenCalledTimes(1);
      expect(mocks.closeProgress).toHaveBeenCalledTimes(1);
      expect(mocks.closeChanges).toHaveBeenCalledTimes(1);
      expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
      expect(mocks.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves both limiter setup and cleanup failures", async () => {
    const startup = new Error("Synthetic key limiter setup failure");
    const cleanup = new Error("Synthetic merchant limiter shutdown failure");
    mocks.createApiKeyLimiter.mockRejectedValueOnce(startup);
    mocks.closeMerchants.mockRejectedValueOnce(cleanup);

    await expect(createAppRuntime(options)).rejects.toMatchObject({
      errors: [startup, { errors: [cleanup] }],
    });
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});

it("releases the managed SSE admission on shutdown", async () => {
  const runtime = await createAppRuntime(options);
  await runtime.close();
  expect(mocks.closeSse).toHaveBeenCalledTimes(1);
});

it("cleans existing resources when SSE admission initialization fails", async () => {
  const failure = new Error("Synthetic SSE admission failure");
  mocks.createSse.mockRejectedValueOnce(failure);
  await expect(createAppRuntime(options)).rejects.toBe(failure);
  expect(mocks.closeSse).not.toHaveBeenCalled();
  expect(mocks.closeMerchants).toHaveBeenCalledTimes(1);
  expect(mocks.closeApiKeys).toHaveBeenCalledTimes(1);
  expect(mocks.destroy).toHaveBeenCalledTimes(1);
});

describe("API storage lifecycle", () => {
  it("starts without storage when no connection is configured", async () => {
    const runtime = await createAppRuntime(options);
    try {
      expect(runtime.storage).toBeUndefined();
      expect(mocks.createStorage).toHaveBeenCalledOnce();
    } finally {
      await runtime.close();
    }
    expect(mocks.closeStorage).not.toHaveBeenCalled();
  });

  it("exposes an owned client and closes it once across repeated shutdown requests", async () => {
    mocks.createStorage.mockReturnValue(storage);
    const runtime = await createAppRuntime(options);
    try {
      expect(runtime.storage).toBe(storage);
      expect(storage.get).not.toHaveBeenCalled();
      expect(storage.head).not.toHaveBeenCalled();
      expect(storage.signDownload).not.toHaveBeenCalled();
    } finally {
      const closing = runtime.close();
      expect(runtime.close()).toBe(closing);
      await closing;
    }
    expect(mocks.closeStorage).toHaveBeenCalledOnce();
  });

  it("exposes injected storage and leaves its lifetime to the caller", async () => {
    const runtime = await createAppRuntime({ ...options, storage });
    try {
      expect(runtime.storage).toBe(storage);
      expect(mocks.createStorage).not.toHaveBeenCalled();
    } finally {
      await runtime.close();
    }
    expect(mocks.closeStorage).not.toHaveBeenCalled();
    expect(mocks.stopJobs).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("releases an owned client when a later startup operation fails", async () => {
    mocks.createStorage.mockReturnValue(storage);
    const failure = new Error("Synthetic progress setup failure");
    mocks.createProgress.mockRejectedValueOnce(failure);
    await expect(createAppRuntime(options)).rejects.toBe(failure);
    expect(mocks.closeStorage).toHaveBeenCalledOnce();
    expect(mocks.closeCache).toHaveBeenCalledOnce();
    expect(mocks.clearKeys).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("cleans up existing resources when storage construction fails", async () => {
    const failure = new Error("Synthetic storage configuration failure");
    mocks.createStorage.mockImplementationOnce(() => {
      throw failure;
    });
    await expect(createAppRuntime(options)).rejects.toBe(failure);
    expect(mocks.closeStorage).not.toHaveBeenCalled();
    expect(mocks.createMerchantLimiter).not.toHaveBeenCalled();
    expect(mocks.closeEmail).toHaveBeenCalledOnce();
    expect(mocks.stopJobs).toHaveBeenCalledOnce();
    expect(mocks.closeAuth).toHaveBeenCalledOnce();
    expect(mocks.closeCallbacks).toHaveBeenCalledOnce();
    expect(mocks.clearKeys).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("leaves injected storage open when startup fails", async () => {
    const failure = new Error("Synthetic limiter setup failure");
    mocks.createMerchantLimiter.mockRejectedValueOnce(failure);
    await expect(createAppRuntime({ ...options, storage })).rejects.toBe(failure);
    expect(mocks.createStorage).not.toHaveBeenCalled();
    expect(mocks.closeStorage).not.toHaveBeenCalled();
    expect(mocks.stopJobs).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("aggregates storage cleanup failures and waits for the other resources", async () => {
    mocks.createStorage.mockReturnValue(storage);
    const storageFailure = new Error("Synthetic storage shutdown failure");
    const queueFailure = new Error("Synthetic queue shutdown failure");
    mocks.closeStorage.mockImplementationOnce(() => {
      throw storageFailure;
    });
    mocks.stopJobs.mockRejectedValueOnce(queueFailure);
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.closeProgress.mockReturnValueOnce(pending);
    const runtime = await createAppRuntime(options);
    runtime.readinessState.acceptingWork = true;
    const outcome = runtime.close().catch((error: unknown) => error);
    try {
      await vi.waitFor(() => expect(mocks.closeStorage).toHaveBeenCalledOnce());
      expect(runtime.readinessState.acceptingWork).toBe(false);
      expect(mocks.clearKeys).not.toHaveBeenCalled();
      expect(mocks.destroy).not.toHaveBeenCalled();
    } finally {
      release();
    }
    const error = await outcome;
    if (!(error instanceof AggregateError)) throw new Error("Expected a cleanup aggregate");
    expect(error.errors).toHaveLength(2);
    expect(error.errors).toEqual(expect.arrayContaining([storageFailure, queueFailure]));
    expect(mocks.closeChanges).toHaveBeenCalledOnce();
    expect(mocks.clearKeys).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("keeps both startup and storage cleanup errors when initialization fails", async () => {
    mocks.createStorage.mockReturnValue(storage);
    const startupFailure = new Error("Synthetic progress setup failure");
    const storageFailure = new Error("Synthetic storage shutdown failure");
    mocks.createProgress.mockRejectedValueOnce(startupFailure);
    mocks.closeStorage.mockImplementationOnce(() => {
      throw storageFailure;
    });
    const error = await createAppRuntime(options).catch((failure: unknown) => failure);
    if (!(error instanceof AggregateError)) throw new Error("Expected a startup aggregate");
    expect(error.errors[0]).toBe(startupFailure);
    expect(error.errors[1]).toBeInstanceOf(AggregateError);
    expect(error.errors[1].errors).toContain(storageFailure);
    expect(mocks.clearKeys).toHaveBeenCalledOnce();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });
});
