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
}));

vi.mock("../../src/clients/index.js", () => ({
  createApiResourceChangeListener: mocks.createListener,
}));

const config = { DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused" };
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

function create() {
  const resource = createConfiguredResourceChanges(config);
  resources.push(resource);
  return resource;
}

describe("managed API resource changes", () => {
  it("shares its hub with the configured listener and starts only when requested", async () => {
    const resource = create();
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
    const resource = create();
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
    const resource = create();
    const closing = resource.close();
    await expect(closing).rejects.toBe(failure);
    expect(resource.close()).toBe(closing);
    expect(() => resource.source.subscribe(target)).toThrow();
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("keeps separate application instances independent during cleanup", async () => {
    const first = create();
    const second = create();
    expect(first.source).not.toBe(second.source);
    await first.close();
    const subscription = second.source.subscribe(target);
    subscription.close();
    await second.close();
    expect(mocks.createListener).toHaveBeenCalledTimes(2);
    expect(mocks.close).toHaveBeenCalledTimes(2);
  });
});
