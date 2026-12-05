import type { EventBusMessage } from "@atlas/contract";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPubSubEventPublisher } from "../../src/event/pubsub.js";
import { InfraError } from "../../src/shared/errors.js";

const harness = vi.hoisted(() => ({
  calls: [] as string[],
  clients: [] as unknown[],
  topics: [] as string[],
  publishMessage: vi.fn(),
  flush: vi.fn(),
  close: vi.fn(),
}));

vi.mock("@google-cloud/pubsub", () => ({
  PubSub: class {
    constructor(options: unknown) {
      harness.clients.push(options);
    }
    topic(name: string) {
      harness.topics.push(name);
      return { publishMessage: harness.publishMessage, flush: harness.flush };
    }
    close() {
      return harness.close();
    }
  },
}));

const topic = "projects/atlas-dev/topics/atlas-dev-events";
const eventId = "00000000-0000-4000-8000-000000000001";
const message: EventBusMessage = {
  data: JSON.stringify({ id: eventId }),
  attributes: { eventId, eventType: "payment.succeeded" },
};

beforeEach(() => {
  harness.calls.length = 0;
  harness.clients.length = 0;
  harness.topics.length = 0;
  harness.publishMessage.mockReset().mockResolvedValue("message-1");
  harness.flush.mockReset().mockImplementation(async () => {
    harness.calls.push("flush");
  });
  harness.close.mockReset().mockImplementation(async () => {
    harness.calls.push("close");
  });
});

describe("Pub/Sub event publisher", () => {
  it("publishes the body as UTF-8 bytes with its attributes", async () => {
    const publisher = await createPubSubEventPublisher({ topic });

    await publisher.publish(message);

    expect(harness.clients).toEqual([{ projectId: "atlas-dev" }]);
    expect(harness.topics).toEqual([topic]);
    expect(harness.publishMessage).toHaveBeenCalledWith({
      data: Buffer.from(message.data, "utf8"),
      attributes: message.attributes,
    });
  });

  it("rejects when Pub/Sub does not accept the message", async () => {
    harness.publishMessage.mockRejectedValueOnce(new Error("unavailable"));
    const publisher = await createPubSubEventPublisher({ topic });

    await expect(publisher.publish(message)).rejects.toThrow("unavailable");
  });

  it("flushes batched messages before closing the client", async () => {
    const publisher = await createPubSubEventPublisher({ topic });

    await publisher.close();

    expect(harness.calls).toEqual(["flush", "close"]);
  });

  it("closes the client even when the final flush fails", async () => {
    harness.flush.mockRejectedValueOnce(new Error("unavailable"));
    const publisher = await createPubSubEventPublisher({ topic });

    await expect(publisher.close()).rejects.toThrow("unavailable");
    expect(harness.close).toHaveBeenCalledOnce();
  });

  it.each(["atlas-dev-events", "projects/atlas-dev/subscriptions/atlas-dev-events"])(
    "rejects %s before loading the client",
    async (name) => {
      await expect(createPubSubEventPublisher({ topic: name })).rejects.toThrow(InfraError);
      expect(harness.clients).toEqual([]);
    },
  );
});
