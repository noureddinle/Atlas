import type { WebhooksConfig } from "@atlas/config";
import { deliverWebhooksJob, type EventQueue, publishOutboxJob } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp, type WebhooksApp } from "../../src/app/index.js";
import { createConfiguredEventQueue } from "../../src/clients/index.js";
import { testConfig } from "../support/config.js";
import { received, stubEventQueue } from "../support/events.js";
import { stubJobQueue } from "../support/queue.js";

// A real SQS client would reach AWS with whatever credentials the machine has.
vi.mock("../../src/clients/index.js", async (original) => {
  const actual = await original<typeof import("../../src/clients/index.js")>();
  return { ...actual, createConfiguredEventQueue: vi.fn(actual.createConfiguredEventQueue) };
});

const apps: WebhooksApp[] = [];
let queue: ReturnType<typeof stubJobQueue>;

async function start(config: WebhooksConfig = testConfig, eventQueue?: EventQueue) {
  const app = await buildApp({ config, logger: false, ...(eventQueue ? { eventQueue } : {}) });
  apps.push(app);
  return app;
}

beforeEach(() => {
  queue = stubJobQueue();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.restoreAllMocks();
});

describe("receives events from the queue", () => {
  it("has no push endpoint", async () => {
    const app = await start();
    const response = await app.inject({ method: "POST", url: "/pubsub/events", payload: {} });

    expect(response.statusCode).toBe(404);
  });

  it("leaves a message in the queue when the database is down", async () => {
    const events = stubEventQueue([[received()]]);
    await start(testConfig, events);

    // The consumer polls again only after a backoff, once the failed fan-out has settled.
    await vi.waitFor(() => expect(events.receive).toHaveBeenCalledTimes(2), { timeout: 5_000 });

    expect(events.delete).not.toHaveBeenCalled();
  });

  it("receives once delivery runs, and stops receiving before delivery stops", async () => {
    const events = stubEventQueue();
    const app = await start(testConfig, events);

    await vi.waitFor(() => expect(events.receive).toHaveBeenCalledOnce());
    const signal = events.receive.mock.calls[0]?.[0].signal;
    const lastWork = Math.max(...queue.work.mock.invocationCallOrder);
    expect(lastWork).toBeLessThan(events.receive.mock.invocationCallOrder[0] ?? 0);

    let receivingWhenDeliveryStopped: boolean | undefined;
    queue.stop.mockImplementation(async () => {
      receivingWhenDeliveryStopped = signal?.aborted === false;
    });
    await app.close();

    expect(receivingWhenDeliveryStopped).toBe(false);
    // Its owner closes an injected queue.
    expect(events.close).not.toHaveBeenCalled();
  });

  it("closes the queue it configured from EVENT_QUEUE_URL", async () => {
    const events = stubEventQueue();
    vi.mocked(createConfiguredEventQueue).mockReturnValueOnce(events);
    const config = {
      ...testConfig,
      EVENT_QUEUE_URL: "https://sqs.eu-west-3.amazonaws.com/123456789012/atlas-dev-webhook-events",
    };
    const app = await start(config);

    expect(createConfiguredEventQueue).toHaveBeenCalledWith(config);
    await vi.waitFor(() => expect(events.receive).toHaveBeenCalledOnce());
    await app.close();

    expect(events.close).toHaveBeenCalledOnce();
    expect(Math.max(...queue.stop.mock.invocationCallOrder)).toBeLessThan(
      events.close.mock.invocationCallOrder[0] ?? 0,
    );
  });
});

describe("delivers and sweeps while it runs", () => {
  it("delivers webhooks while it runs", async () => {
    const app = await start();

    expect(queue.start).toHaveBeenCalledOnce();
    for (const job of [deliverWebhooksJob, publishOutboxJob]) {
      expect(queue.work).toHaveBeenCalledWith(job, expect.any(Function), expect.anything());
    }

    await app.close();

    expect(queue.stop).toHaveBeenCalledOnce();
  });

  it("releases everything when the job queue cannot start", async () => {
    queue.start.mockRejectedValue(new Error("database unavailable"));
    const events = stubEventQueue();

    await expect(start(testConfig, events)).rejects.toThrow("database unavailable");
    expect(queue.stop).toHaveBeenCalledOnce();
    expect(events.receive).not.toHaveBeenCalled();
  });
});
