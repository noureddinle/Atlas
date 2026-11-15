import { getConfig } from "@software/config";
import type { DatabaseClient } from "@software/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppRuntime } from "../../src/app/runtime.js";

const mocks = vi.hoisted(() => ({
  createDatabase: vi.fn(),
  createCrypto: vi.fn(),
  createJobs: vi.fn(),
  createAuthLimiter: vi.fn(),
  createCallbackLimiter: vi.fn(),
  createCache: vi.fn(),
  createProgress: vi.fn(),
  createChanges: vi.fn(),
  createEmailPublisher: vi.fn(),
  destroy: vi.fn(),
  clearKeys: vi.fn(),
  stopJobs: vi.fn(),
  closeAuth: vi.fn(),
  closeCallbacks: vi.fn(),
  closeCache: vi.fn(),
  closeProgress: vi.fn(),
  closeChanges: vi.fn(),
  startChanges: vi.fn(),
  subscribeChanges: vi.fn(),
  closeEmail: vi.fn(),
  readProgress: vi.fn(),
}));

vi.mock("@software/db", () => ({ createDatabase: mocks.createDatabase }));
vi.mock("../../src/bootstrap/index.js", () => ({
  createConfiguredApiCrypto: mocks.createCrypto,
  createApiJobQueue: mocks.createJobs,
  createConfiguredAuthRateLimiter: mocks.createAuthLimiter,
  createConfiguredCallbackRateLimiter: mocks.createCallbackLimiter,
  createConfiguredCache: mocks.createCache,
  createConfiguredAssistantProgress: mocks.createProgress,
  createConfiguredResourceChanges: mocks.createChanges,
}));
vi.mock("../../src/clients/index.js", () => ({
  createApiEmailPublisher: mocks.createEmailPublisher,
}));
vi.mock("../../src/middleware/index.js", () => ({
  createRateLimitMiddleware: vi.fn(() => vi.fn()),
}));
vi.mock("../../src/modules/auth/index.js", () => ({
  createAuthEmailScheduler: vi.fn(() => ({})),
}));

const options = {
  config: getConfig({
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:1/software_test",
    AI_SERVICE_URL: "http://localhost:8000",
    AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
    ASSISTANT_TOOL_SIGNING_KEY: "c".repeat(64),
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
const database = { destroy: mocks.destroy };

beforeEach(() => {
  vi.resetAllMocks();
  for (const close of [
    mocks.destroy,
    mocks.stopJobs,
    mocks.closeAuth,
    mocks.closeCallbacks,
    mocks.closeCache,
    mocks.closeProgress,
    mocks.closeChanges,
    mocks.closeEmail,
  ]) {
    close.mockResolvedValue(undefined);
  }
  mocks.createDatabase.mockReturnValue(database);
  mocks.createCrypto.mockReturnValue({ fieldEncryptor: encryption });
  mocks.createJobs.mockReturnValue({ stop: mocks.stopJobs });
  mocks.createAuthLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeAuth });
  mocks.createCallbackLimiter.mockResolvedValue({ limiter: {}, close: mocks.closeCallbacks });
  mocks.createCache.mockResolvedValue({ cache: {}, close: mocks.closeCache });
  mocks.createProgress.mockResolvedValue({ store: progress, close: mocks.closeProgress });
  mocks.createChanges.mockReturnValue(changes);
  mocks.createEmailPublisher.mockReturnValue({ close: mocks.closeEmail });
});

describe("API runtime resource ownership", () => {
  it("exposes managed progress and notifications without reading or starting them", async () => {
    const runtime = await createAppRuntime(options);
    try {
      expect(runtime.assistantProgress).toBe(progress);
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
    expect(runtime.assistantProgress).toBeUndefined();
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
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["progress", mocks.closeProgress],
    ["notifications", mocks.closeChanges],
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
    expect(mocks.clearKeys).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});
