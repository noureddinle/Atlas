import type { DatabaseClient, OutboxEvent } from "@atlas/db";
import { type EventPublisher, type JobQueue, relayOutboxJob } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createOutboxRelayHandler } from "../../../src/modules/outbox/relay/handler.js";
import { createOutboxRelayProcessor } from "../../../src/modules/outbox/relay/processing.js";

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
    source_occurred_at: createdAt,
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

    await expect(relay([stored])).resolves.toMatchObject({
      relayed: 1,
      invalidEvents: [],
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

    await expect(relay([invalid, valid])).resolves.toMatchObject({
      relayed: 1,
      invalidEvents: [{ eventId: invalid.id, eventType: "payment.succeeded" }],
    });
    expect(publish).toHaveBeenCalledOnce();
    expect(repo.markOutboxEventsRelayed).toHaveBeenCalledWith(expect.anything(), [valid.id]);
  });
});

it("relays a valid event behind a full batch of invalid events", async () => {
  const invalid = [event(1, "pending"), event(2, "pending")];
  const valid = event(3);
  const db = {} as DatabaseClient;
  const publish = vi.fn<EventPublisher["publish"]>().mockResolvedValue(undefined);
  const queue = { send: vi.fn<JobQueue["send"]>().mockResolvedValue("job") };
  const ctx = context();

  vi.clearAllMocks();
  repo.listUnrelayedOutboxEvents.mockResolvedValueOnce(invalid).mockResolvedValueOnce([valid]);

  const relay = createOutboxRelayProcessor({ db, publisher: { publish }, batchSize: 2 });
  const handler = createOutboxRelayHandler({ relay, queue });

  await handler({ version: 1 }, ctx as never);

  expect(publish).not.toHaveBeenCalled();
  expect(queue.send).toHaveBeenCalledWith(relayOutboxJob, {
    version: 1,
    afterEventId: invalid[1]?.id,
  });

  const continuation = relayOutboxJob.parse(queue.send.mock.calls[0]?.[1]);
  await handler(continuation, ctx as never);

  expect(repo.listUnrelayedOutboxEvents).toHaveBeenNthCalledWith(2, db, {
    limit: 2,
    after_event_id: invalid[1]?.id,
  });
  expect(publish).toHaveBeenCalledOnce();
  expect(repo.markOutboxEventsRelayed).toHaveBeenLastCalledWith(db, [valid.id]);
  expect(queue.send).toHaveBeenCalledOnce();
});
