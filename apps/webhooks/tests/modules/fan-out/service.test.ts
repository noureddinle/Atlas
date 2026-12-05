import type { DatabaseClient } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEventFanOutService } from "../../../src/modules/fan-out/service.js";
import { event, merchantId } from "../../support/events.js";

const trx = vi.hoisted(() => ({ name: "trx" }));
const repo = vi.hoisted(() => ({
  lockOutboxEventForPublication: vi.fn(),
  enqueueWebhookDeliveries: vi.fn(),
  markOutboxEventsPublished: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...repo,
  withTransaction: async (_db: unknown, work: (transaction: unknown) => unknown) => work(trx),
}));

const enqueueDeliveries = vi.fn(async () => {});
const service = createEventFanOutService({ db: {} as DatabaseClient, enqueueDeliveries });
const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
  fn.mock.invocationCallOrder[0] ?? 0;

beforeEach(() => {
  vi.clearAllMocks();
  repo.enqueueWebhookDeliveries.mockResolvedValue(2n);
  repo.markOutboxEventsPublished.mockResolvedValue(1n);
});

describe("event fan-out", () => {
  it("locks the event, creates its deliveries, marks it published, then wakes delivery", async () => {
    repo.lockOutboxEventForPublication.mockResolvedValue({ id: event.id, published_at: null });

    await expect(service.fanOut(event)).resolves.toEqual({
      status: "published",
      deliveriesCreated: 2n,
    });
    expect(repo.lockOutboxEventForPublication).toHaveBeenCalledWith(trx, {
      merchant_id: merchantId,
      event_id: event.id,
    });
    expect(repo.enqueueWebhookDeliveries).toHaveBeenCalledWith(trx, event.id);
    expect(repo.markOutboxEventsPublished).toHaveBeenCalledWith(trx, [event.id]);
    expect(enqueueDeliveries).toHaveBeenCalledWith(trx);

    expect(order(repo.lockOutboxEventForPublication)).toBeLessThan(
      order(repo.enqueueWebhookDeliveries),
    );
    expect(order(repo.enqueueWebhookDeliveries)).toBeLessThan(
      order(repo.markOutboxEventsPublished),
    );
    expect(order(repo.markOutboxEventsPublished)).toBeLessThan(order(enqueueDeliveries));
  });

  it("does not wake delivery when no endpoint subscribes", async () => {
    repo.lockOutboxEventForPublication.mockResolvedValue({ id: event.id, published_at: null });
    repo.enqueueWebhookDeliveries.mockResolvedValue(0n);

    await expect(service.fanOut(event)).resolves.toEqual({
      status: "published",
      deliveriesCreated: 0n,
    });
    expect(repo.markOutboxEventsPublished).toHaveBeenCalledWith(trx, [event.id]);
    expect(enqueueDeliveries).not.toHaveBeenCalled();
  });

  it.each([
    ["already published", { id: event.id, published_at: new Date() }, "already_published"],
    ["unknown", undefined, "unknown_event"],
  ])("leaves an %s event alone", async (_case, stored, status) => {
    repo.lockOutboxEventForPublication.mockResolvedValue(stored);

    await expect(service.fanOut(event)).resolves.toEqual({ status });
    expect(repo.enqueueWebhookDeliveries).not.toHaveBeenCalled();
    expect(repo.markOutboxEventsPublished).not.toHaveBeenCalled();
    expect(enqueueDeliveries).not.toHaveBeenCalled();
  });
});
