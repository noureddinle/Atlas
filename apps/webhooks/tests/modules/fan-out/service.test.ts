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

const service = createEventFanOutService({ db: {} as DatabaseClient });

beforeEach(() => {
  vi.clearAllMocks();
  repo.enqueueWebhookDeliveries.mockResolvedValue(2n);
  repo.markOutboxEventsPublished.mockResolvedValue(1n);
});

describe("event fan-out", () => {
  it("locks the stored event, creates its deliveries, then marks it published", async () => {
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

    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0];
    expect(order(repo.lockOutboxEventForPublication)).toBeLessThan(
      order(repo.enqueueWebhookDeliveries) ?? 0,
    );
    expect(order(repo.enqueueWebhookDeliveries)).toBeLessThan(
      order(repo.markOutboxEventsPublished) ?? 0,
    );
  });

  it.each([
    ["already published", { id: event.id, published_at: new Date() }, "already_published"],
    ["unknown", undefined, "unknown_event"],
  ])("leaves an %s event alone", async (_case, stored, status) => {
    repo.lockOutboxEventForPublication.mockResolvedValue(stored);

    await expect(service.fanOut(event)).resolves.toEqual({ status });
    expect(repo.enqueueWebhookDeliveries).not.toHaveBeenCalled();
    expect(repo.markOutboxEventsPublished).not.toHaveBeenCalled();
  });
});
