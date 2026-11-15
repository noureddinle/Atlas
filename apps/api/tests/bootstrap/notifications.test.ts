import { noopLogger } from "@software/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createConfiguredResourceChanges,
  type ManagedResourceChanges,
} from "../../src/bootstrap/notifications.js";

const mocks = vi.hoisted(() => ({
  createListener: vi.fn(),
  start: vi.fn(),
  close: vi.fn(),
  createRedisClient: vi.fn(),
}));

vi.mock("../../src/clients/index.js", () => ({
  createApiResourceChangeListener: mocks.createListener,
  createConfiguredRedisClient: mocks.createRedisClient,
}));

const config = {
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  NODE_ENV: "test" as const,
};
const target = {
  resource: "payment" as const,
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  mode: "test" as const,
  resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};
const resources: ManagedResourceChanges[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.close.mockResolvedValue(undefined);
  mocks.createListener.mockReturnValue({ start: mocks.start, close: mocks.close });
});

afterEach(async () => {
  await Promise.allSettled(resources.splice(0).map((resource) => resource.close()));
});

async function create() {
  const resource = await createConfiguredResourceChanges(config);
  resources.push(resource);
  return resource;
}

describe("managed API resource changes", () => {
  it("shares its hub with the configured listener and starts only when requested", async () => {
    const resource = await create();
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.createListener).toHaveBeenCalledWith(config, {
      hub: resource.source,
      logger: noopLogger,
    });
    resource.start();
    expect(mocks.start).toHaveBeenCalledTimes(1);
    await resource.close();
  });

  it("releases subscriptions immediately while awaiting one shared shutdown promise", async () => {
    let release = () => {};
    mocks.close.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const resource = await create();
    const subscription = resource.source.subscribe(target);
    const rejected = expect(
      subscription.wait({
        signal: new AbortController().signal,
        timeoutMs: 10_000,
      }),
    ).rejects.toMatchObject({ code: "shutdown_in_progress" });
    let finished = false;
    const closing = resource.close();
    const completed = closing.then(() => {
      finished = true;
    });
    try {
      expect(resource.close()).toBe(closing);
      await rejected;
      expect(() => resource.source.subscribe(target)).toThrow();
      expect(finished).toBe(false);
      expect(mocks.close).toHaveBeenCalledTimes(1);
    } finally {
      release();
      await completed;
    }
  });

  it("leaves the hub closed when listener shutdown fails and preserves that failure", async () => {
    const failure = new Error("Synthetic listener shutdown failure");
    mocks.close.mockRejectedValue(failure);
    const resource = await create();
    const closing = resource.close();
    await expect(closing).rejects.toBe(failure);
    expect(resource.close()).toBe(closing);
    expect(() => resource.source.subscribe(target)).toThrow();
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("keeps separate application instances independent during cleanup", async () => {
    const first = await create();
    const second = await create();
    expect(first.source).not.toBe(second.source);
    await first.close();
    const subscription = second.source.subscribe(target);
    subscription.close();
    await second.close();
    expect(mocks.createListener).toHaveBeenCalledTimes(2);
    expect(mocks.close).toHaveBeenCalledTimes(2);
  });

  it("cleans up the allocated hub and PostgreSQL listener if Redis construction fails", async () => {
    const failure = new Error("Synthetic Redis construction failure");
    mocks.createRedisClient.mockRejectedValue(failure);
    mocks.close.mockRejectedValue(new Error("Synthetic cleanup failure"));
    await expect(
      createConfiguredResourceChanges({ ...config, REDIS_URL: "redis://127.0.0.1:1" }),
    ).rejects.toBe(failure);
    const hub = mocks.createListener.mock.calls[0]?.[1].hub;
    expect(() => hub.subscribe(target)).toThrow();
    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("disconnects a Redis client rejected during listener construction", async () => {
    const disconnect = vi.fn();
    mocks.createRedisClient.mockResolvedValue({ status: "ready", disconnect });
    await expect(
      createConfiguredResourceChanges({ ...config, REDIS_URL: "redis://127.0.0.1:1" }),
    ).rejects.toThrow();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("attempts both transport cleanups and keeps subscriptions closed when both fail", async () => {
    const postgresError = new Error("Synthetic PostgreSQL close failure");
    const redisError = new Error("Synthetic Redis close failure");
    mocks.createRedisClient.mockResolvedValue({
      status: "wait",
      options: {},
      disconnect: vi.fn(() => {
        throw redisError;
      }),
    });
    mocks.close.mockRejectedValue(postgresError);
    const resource = await createConfiguredResourceChanges({
      ...config,
      REDIS_URL: "redis://127.0.0.1:1",
    });
    resources.push(resource);
    const closing = resource.close();
    await expect(closing).rejects.toMatchObject({ errors: [postgresError, redisError] });
    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(() => resource.source.subscribe(target)).toThrow();
  });
});
