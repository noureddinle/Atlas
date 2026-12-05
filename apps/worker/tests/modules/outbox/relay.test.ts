import type { DatabaseClient, OutboxEvent } from "@atlas/db";
import type { EventPublisher, JobQueue } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createOutboxHandler } from "../../../src/modules/outbox/handler.js";
import { createOutboxRelayHandler } from "../../../src/modules/outbox/relay/handler.js";
import {
  createOutboxRelayProcessor,
  type OutboxRelayResult,
} from "../../../src/modules/outbox/relay/processing.js";

const repo = vi.hoisted(() => ({
  listUnrelayedOutboxEvents: vi.fn(),
  markOutboxEventsRelayed: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...repo,
}));

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const createdAt = new Date("2026-12-01T10:00:00Z");

function event(n: number, status = "succeeded"): OutboxEvent {
  const id = `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, "0")}`;

  return {
    id,
    merchant_id: merchantId,
    type: "payment.succeeded",
    data: {
      payment: {
        id,
        merchantId,
        walletId: merchantId,
        paymentLinkId: null,
        status,
        amountMinor: "2500",
        amountRefundedMinor: "0",
        currency: "MAD",
        orderRef: `order-${n}`,
        failureCode: null,
        succeededAt: null,
        createdAt: createdAt.toISOString(),
        updatedAt: createdAt.toISOString(),
        version: 1,
      },
    },
    published_at: null,
    created_at: createdAt,
  };
}

const context = () => ({
  signal: new AbortController().signal,
  logger: { info: vi.fn(), error: vi.fn() },
});

describe("outbox relay", () => {
  const publish = vi.fn<EventPublisher["publish"]>();

  beforeEach(() => {
    vi.clearAllMocks();
    publish.mockResolvedValue(undefined);
    repo.markOutboxEventsRelayed.mockResolvedValue(0n);
  });

  function relay(events: OutboxEvent[], batchSize = 100) {
    repo.listUnrelayedOutboxEvents.mockResolvedValue(events);

    return createOutboxRelayProcessor({
      db: {} as DatabaseClient,
      publisher: { publish },
      batchSize,
    }).relayBatch();
  }

  it("publishes the public envelope with its attributes, then marks it relayed", async () => {
    const stored = event(1);

    await expect(relay([stored])).resolves.toEqual({
      relayed: 1,
      invalidEvents: [],
      batchFull: false,
    });

    const message = publish.mock.calls[0]?.[0];
    expect(message?.attributes).toEqual({ eventId: stored.id, eventType: "payment.succeeded" });
    expect(JSON.parse(message?.data ?? "")).toMatchObject({
      id: stored.id,
      merchantId,
      createdAt: "2026-12-01T10:00:00.000Z",
      apiVersion: "v1",
    });
    expect(repo.markOutboxEventsRelayed).toHaveBeenCalledWith(expect.anything(), [stored.id]);
  });

  it("marks only what the bus accepted, then fails the run", async () => {
    const events = [event(1), event(2), event(3)];
    publish.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("unavailable"));

    await expect(relay(events)).rejects.toThrow("rejected 1 of 3");
    expect(repo.markOutboxEventsRelayed).toHaveBeenCalledWith(expect.anything(), [
      events[0]?.id,
      events[2]?.id,
    ]);
  });

  it("leaves events this release cannot validate unrelayed and keeps going", async () => {
    const invalid = event(1, "pending");
    const valid = event(2);

    await expect(relay([invalid, valid])).resolves.toEqual({
      relayed: 1,
      invalidEvents: [{ eventId: invalid.id, eventType: "payment.succeeded" }],
      batchFull: false,
    });
    expect(publish).toHaveBeenCalledOnce();
    expect(repo.markOutboxEventsRelayed).toHaveBeenCalledWith(expect.anything(), [valid.id]);
  });

  it("reports a full batch", async () => {
    await expect(relay([event(1), event(2)], 2)).resolves.toMatchObject({ batchFull: true });
  });
});

describe("outbox relay handler", () => {
  async function run(result: OutboxRelayResult) {
    const queue = { send: vi.fn<JobQueue["send"]>(async () => "job") };
    const ctx = context();
    const handler = createOutboxRelayHandler({ relay: { relayBatch: async () => result }, queue });

    await handler({ version: 1 }, ctx as never);

    return { queue, logger: ctx.logger };
  }

  it("wakes itself after a full batch that made progress", async () => {
    const { queue } = await run({ relayed: 100, invalidEvents: [], batchFull: true });

    expect(queue.send).toHaveBeenCalledWith(expect.objectContaining({ name: "relay-outbox" }), {
      version: 1,
    });
  });

  it("waits for the schedule when a full batch made no progress", async () => {
    const invalidEvents = [{ eventId: event(1).id, eventType: "payment.succeeded" }];
    const { queue, logger } = await run({ relayed: 0, invalidEvents, batchFull: true });

    expect(queue.send).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith({ events: invalidEvents }, expect.any(String));
  });
});

describe("outbox handler", () => {
  it.each([
    [true, ["relay-outbox"]],
    [false, []],
  ])("passes the outbox wake on to the relay only when it runs (%s)", async (relay, expected) => {
    const queue = { send: vi.fn<JobQueue["send"]>(async () => "job") };
    const handler = createOutboxHandler({
      service: {
        publishBatch: async () => ({ publishedCount: 1, deliveriesCreated: 0n, batchFull: false }),
      },
      queue,
      relay,
    });

    await handler({ version: 1 }, context() as never);

    expect(queue.send.mock.calls.map(([job]) => job.name)).toEqual(expected);
  });
});
