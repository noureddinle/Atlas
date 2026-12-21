import { toEventBusMessage } from "@atlas/contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEventConsumer,
  type EventConsumerOptions,
} from "../../../src/modules/fan-out/consumer.js";
import type { EventFanOutService } from "../../../src/modules/fan-out/service.js";
import { event, received, stubEventQueue } from "../../support/events.js";

const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const consumers: ReturnType<typeof createEventConsumer>[] = [];

function consume(
  queue: ReturnType<typeof stubEventQueue>,
  fanOut: EventFanOutService["fanOut"],
  options: Partial<EventConsumerOptions> = {},
) {
  const service = { fanOut: vi.fn(fanOut) };
  const consumer = createEventConsumer({ queue, service, logger, ...options });
  consumers.push(consumer);
  void consumer.start();
  return { consumer, service };
}

/** The consumer polls again only after it has settled every message of the previous batch. */
const settled = (queue: ReturnType<typeof stubEventQueue>, receives = 2) =>
  vi.waitFor(() => expect(queue.receive).toHaveBeenCalledTimes(receives));

const logged = (level: keyof typeof logger, message: string) =>
  logger[level].mock.calls.filter(([, msg]) => msg === message);

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(async () => {
  await Promise.all(consumers.splice(0).map((consumer) => consumer.stop()));
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("event consumer acknowledgement", () => {
  it("deletes a message once its event is published", async () => {
    const message = received();
    const queue = stubEventQueue([[message]]);
    const { service } = consume(queue, async () => ({
      status: "published",
      deliveriesCreated: 2n,
    }));

    await settled(queue);

    expect(service.fanOut).toHaveBeenCalledWith(event);
    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(message.receiptHandle);
    expect(logged("info", "Event fanned out")).toEqual([
      [expect.objectContaining({ eventId: event.id, deliveriesCreated: "2" }), "Event fanned out"],
    ]);
  });

  it.each([
    ["an event no endpoint subscribes to", { status: "published", deliveriesCreated: 0n }],
    ["a duplicate of a published event", { status: "already_published" }],
  ] as const)("deletes %s", async (_case, outcome) => {
    const message = received();
    const queue = stubEventQueue([[message]]);
    consume(queue, async () => outcome);

    await settled(queue);

    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(message.receiptHandle);
  });

  it("backs off when deletion fails and acknowledges the redelivery", async () => {
    const first = received();
    const retry = received();
    const queue = stubEventQueue([[first], [retry]]);
    queue.delete.mockRejectedValueOnce(new Error("throttled"));
    consume(queue, async () => ({ status: "already_published" }));

    await vi.waitFor(() => expect(logged("error", "tick failed")).toHaveLength(1));
    await vi.waitFor(() => expect(queue.delete).toHaveBeenCalledTimes(2), { timeout: 3000 });

    expect(logged("warn", "Event message was not deleted")).toHaveLength(1);
    expect(queue.delete.mock.calls).toEqual([[first.receiptHandle], [retry.receiptHandle]]);
  });
});

describe("event consumer rejection", () => {
  const message = toEventBusMessage(event);

  it.each([
    ["a body that is not JSON", received(message, { data: "{not json" })],
    [
      "attributes that contradict the body",
      received(message, {
        attributes: { ...message.attributes, eventId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000999" },
      }),
    ],
    [
      "an unknown event type",
      received(message, { attributes: { ...message.attributes, eventType: "payment.lost" } }),
    ],
    ["missing attributes", received(message, { attributes: {} })],
  ])("keeps a message with %s for the dead-letter queue", async (_case, malformed) => {
    const queue = stubEventQueue([[malformed]]);
    const { service } = consume(queue, async () => ({ status: "already_published" }));

    await settled(queue);

    expect(service.fanOut).not.toHaveBeenCalled();
    expect(queue.delete).not.toHaveBeenCalled();
    expect(logged("warn", "Rejected a malformed event bus message")).toHaveLength(1);
    expect(logged("error", "tick failed")).toEqual([]);
  });

  it("keeps a message for an event missing from the outbox", async () => {
    const queue = stubEventQueue([[received()]]);
    consume(queue, async () => ({ status: "unknown_event" }));

    await settled(queue);

    expect(queue.delete).not.toHaveBeenCalled();
    expect(logged("warn", "Rejected an event bus message for an unknown event")).toHaveLength(1);
  });

  it.each([
    ["the database is unavailable", new Error("connect ECONNREFUSED")],
    ["delivery jobs cannot be enqueued", new Error("job queue unavailable")],
  ])("keeps the message and backs off when %s", async (_case, failure) => {
    const queue = stubEventQueue([[received()]]);
    consume(queue, async () => {
      throw failure;
    });

    await vi.waitFor(() => expect(logged("error", "tick failed")).toHaveLength(1));

    expect(queue.delete).not.toHaveBeenCalled();
    expect(logged("error", "Event fan-out failed")).toHaveLength(1);
  });

  it("acknowledges what succeeded in a batch and keeps the rest", async () => {
    const [ok, failing] = [received(), received()];
    const queue = stubEventQueue([[ok, failing]]);
    let calls = 0;
    consume(queue, async () => {
      calls += 1;
      if (calls === 2) throw new Error("serialization failure");
      return { status: "published", deliveriesCreated: 1n };
    });

    await vi.waitFor(() => expect(logged("error", "tick failed")).toHaveLength(1));

    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(ok.receiptHandle);
  });
});

describe("event consumer polling", () => {
  it("asks for a full batch and reads the visibility timeout once", async () => {
    const queue = stubEventQueue([[received()], [received()]]);
    consume(queue, async () => ({ status: "already_published" }), { batchSize: 3 });

    await settled(queue, 3);

    expect(queue.receive).toHaveBeenCalledWith({ maxMessages: 3, signal: expect.any(AbortSignal) });
    expect(queue.visibilityTimeoutSeconds).toHaveBeenCalledOnce();
  });

  it("keeps a slow message hidden until its fan-out ends", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const message = received();
    const queue = stubEventQueue([[message]], 30);
    const fanOut = deferred<{ status: "already_published" }>();
    const { service } = consume(queue, () => fanOut.promise);

    await vi.waitFor(() => expect(service.fanOut).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(31_000);

    expect(queue.extendVisibility.mock.calls).toEqual([
      [message.receiptHandle, 30, expect.any(AbortSignal)],
      [message.receiptHandle, 30, expect.any(AbortSignal)],
    ]);

    fanOut.resolve({ status: "already_published" });
    await settled(queue);
    vi.advanceTimersByTime(60_000);

    expect(queue.extendVisibility).toHaveBeenCalledTimes(2);
    expect(queue.delete).toHaveBeenCalledOnce();
  });

  it("cancels a slow renewal before acknowledging and never overlaps renewals", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const queue = stubEventQueue([[received()]], 30);
    const fanOut = deferred<{ status: "already_published" }>();
    const aborted = vi.fn();
    queue.extendVisibility.mockImplementation(async (_, __, signal) => {
      await new Promise<void>((resolve) => {
        signal.addEventListener("abort", () => {
          aborted();
          resolve();
        });
      });
    });
    const { service } = consume(queue, () => fanOut.promise);
    await vi.waitFor(() => expect(service.fanOut).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(45_000);
    fanOut.resolve({ status: "already_published" });
    await settled(queue);

    expect(queue.extendVisibility).toHaveBeenCalledOnce();
    expect(aborted).toHaveBeenCalledBefore(queue.delete);
    expect(queue.delete).toHaveBeenCalledOnce();
  });

  it("cancels the initial queue lookup on shutdown without starting a receive", async () => {
    const queue = stubEventQueue();
    queue.visibilityTimeoutSeconds.mockImplementation(
      (signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve(60))),
    );
    const { consumer } = consume(queue, async () => ({ status: "already_published" }));
    await vi.waitFor(() => expect(queue.visibilityTimeoutSeconds).toHaveBeenCalledOnce());
    await consumer.stop();

    expect(queue.receive).not.toHaveBeenCalled();
    expect(logged("error", "tick failed")).toEqual([]);
  });

  it("ends the long poll when it stops", async () => {
    const queue = stubEventQueue();
    const { consumer } = consume(queue, async () => ({ status: "already_published" }));

    await vi.waitFor(() => expect(queue.receive).toHaveBeenCalledOnce());
    await consumer.stop();

    expect(queue.receive.mock.calls[0]?.[0].signal.aborted).toBe(true);
    expect(queue.receive).toHaveBeenCalledOnce();
  });

  it("lets a message in progress finish before it stops", async () => {
    const message = received();
    const queue = stubEventQueue([[message]]);
    const fanOut = deferred<{ status: "published"; deliveriesCreated: bigint }>();
    const { consumer, service } = consume(queue, () => fanOut.promise);

    await vi.waitFor(() => expect(service.fanOut).toHaveBeenCalled());
    let stopped = false;
    const stopping = consumer.stop().then(() => {
      stopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(stopped).toBe(false);

    fanOut.resolve({ status: "published", deliveriesCreated: 1n });
    await stopping;

    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(message.receiptHandle);
    expect(queue.receive).toHaveBeenCalledOnce();
  });
});
