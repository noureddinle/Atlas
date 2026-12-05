import type { DatabaseClient } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createOutboxSweeper } from "../../../src/modules/fan-out/sweeper.js";

const trx = vi.hoisted(() => ({ name: "trx" }));
const repo = vi.hoisted(() => ({
  claimUnpublishedOutboxEvents: vi.fn(),
  enqueueWebhookDeliveries: vi.fn(),
  markOutboxEventsPublished: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...repo,
  withTransaction: async (_db: unknown, work: (transaction: unknown) => unknown) => work(trx),
}));

const enqueueDeliveries = vi.fn(async () => {});
const sweeper = createOutboxSweeper({
  db: {} as DatabaseClient,
  enqueueDeliveries,
  graceSeconds: 120,
  batchSize: 2,
});
const events = [
  { id: "event-1", merchant_id: "merchant-b" },
  { id: "event-2", merchant_id: "merchant-a" },
];

beforeEach(() => {
  vi.clearAllMocks();
  repo.claimUnpublishedOutboxEvents.mockResolvedValue([...events]);
  repo.enqueueWebhookDeliveries.mockResolvedValue(1n);
  repo.markOutboxEventsPublished.mockImplementation(async (_trx, ids: string[]) =>
    BigInt(ids.length),
  );
});

describe("outbox sweep", () => {
  it("fans out events older than the grace period, merchant by merchant", async () => {
    await expect(sweeper.sweepBatch()).resolves.toEqual({
      publishedCount: 2,
      deliveriesCreated: 2n,
      batchFull: true,
    });
    expect(repo.claimUnpublishedOutboxEvents).toHaveBeenCalledWith(trx, {
      limit: 2,
      older_than_seconds: 120,
    });
    expect(repo.enqueueWebhookDeliveries.mock.calls.map(([, id]) => id)).toEqual([
      "event-2",
      "event-1",
    ]);
    expect(repo.markOutboxEventsPublished).toHaveBeenCalledWith(trx, ["event-2", "event-1"]);
    expect(enqueueDeliveries).toHaveBeenCalledWith(trx);
  });

  it("does not wake delivery when no endpoint subscribes", async () => {
    repo.enqueueWebhookDeliveries.mockResolvedValue(0n);

    await expect(sweeper.sweepBatch()).resolves.toMatchObject({ deliveriesCreated: 0n });
    expect(enqueueDeliveries).not.toHaveBeenCalled();
  });

  it("does nothing when every event was delivered in time", async () => {
    repo.claimUnpublishedOutboxEvents.mockResolvedValue([]);

    await expect(sweeper.sweepBatch()).resolves.toEqual({
      publishedCount: 0,
      deliveriesCreated: 0n,
      batchFull: false,
    });
    expect(enqueueDeliveries).not.toHaveBeenCalled();
  });

  it("rolls back when another publisher marked an event first", async () => {
    repo.markOutboxEventsPublished.mockResolvedValue(1n);

    await expect(sweeper.sweepBatch()).rejects.toThrow("count mismatch");
    expect(enqueueDeliveries).not.toHaveBeenCalled();
  });
});
