import {
  type InvoiceStreamEvent,
  type InvoiceStreamSnapshot,
  InvoiceStreamSnapshotSchema,
} from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InvoiceStreamReadService } from "../../../src/modules/invoices/reads.js";
import { createInvoiceStreamService } from "../../../src/modules/invoices/stream.js";
import { context, id, openInvoice, partial, snapshotForStatus, target } from "./stream-fixtures.js";

const cleanups: Array<() => Promise<void>> = [];
async function open(notifications = true, snapshots: InvoiceStreamSnapshot[] = [openInvoice]) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const getSnapshot = vi.fn<InvoiceStreamReadService["getSnapshot"]>();
  for (const snapshot of snapshots.slice(0, -1)) getSnapshot.mockResolvedValueOnce(snapshot);
  getSnapshot.mockResolvedValue(snapshots.at(-1) ?? openInvoice);
  const service = createInvoiceStreamService({
    getSnapshot,
    ...(notifications ? { changes: hub } : {}),
  });
  let iterator: AsyncIterator<InvoiceStreamEvent> | undefined;
  cleanups.push(async () => {
    controller.abort();
    try {
      await iterator?.return?.();
    } finally {
      hub.close();
    }
  });
  iterator = (await service.stream(context, id, controller.signal))[Symbol.asyncIterator]();
  return {
    hub,
    subscribe,
    controller,
    getSnapshot,
    iterator,
    async expectClosed() {
      const subscription = subscribe.mock.results[0]?.value;
      expect(subscription).toBeDefined();
      await expect(
        subscription.wait({ signal: new AbortController().signal, timeoutMs: 1 }),
      ).rejects.toHaveProperty("code", "shutdown_in_progress");
    },
  };
}
beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  for (const close of cleanups.splice(0)) await close();
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

describe("invoice subscriptions", () => {
  it("rejects initial read failures before allocating an iterator", async () => {
    const getSnapshot = vi
      .fn<InvoiceStreamReadService["getSnapshot"]>()
      .mockRejectedValue(new AppError("not_found", "Synthetic safe failure"));
    await expect(
      createInvoiceStreamService({ getSnapshot }).stream(context, id, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("emits partial balance changes while the invoice header stays unchanged", async () => {
    const f = await open();
    expect((await f.iterator.next()).value).toEqual({
      type: "invoice.snapshot",
      data: openInvoice,
    });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    const next = f.iterator.next();
    f.getSnapshot.mockResolvedValue(partial);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "invoice.snapshot", data: partial });
  });

  it.each(["draft", "open", "paid", "void", "uncollectible"] as const)(
    "continues observing persisted %s invoices",
    async (status) => {
      const snapshot = snapshotForStatus(status);
      const f = await open(true, [snapshot]);
      expect((await f.iterator.next()).value).toEqual({ type: "invoice.snapshot", data: snapshot });
      expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
      const late = InvoiceStreamSnapshotSchema.parse(
        status === "draft"
          ? { ...snapshot, invoice: { ...snapshot.invoice, metadata: { revision: "1" } } }
          : status === "paid" || status === "void"
            ? {
                ...snapshot,
                balance: {
                  ...snapshot.balance,
                  capturedMinor: "9007199254740994",
                  remainingMinor: "0",
                  overpaidMinor: "1",
                },
              }
            : { ...snapshot, balance: partial.balance },
      );
      f.getSnapshot.mockResolvedValue(late);
      const next = f.iterator.next();
      f.hub.notify(target);
      expect((await next).value).toEqual({ type: "invoice.snapshot", data: late });
      f.controller.abort();
      expect((await f.iterator.next()).done).toBe(true);
    },
  );

  it("polls without notifications and deduplicates unchanged snapshots", async () => {
    const f = await open(false);
    await f.iterator.next();
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    f.getSnapshot.mockResolvedValue(partial);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({ type: "invoice.snapshot", data: partial });
  });

  it("reconciles the preflight/subscription race before the first frame", async () => {
    const f = await open(true, [openInvoice, partial]);
    expect(f.subscribe).not.toHaveBeenCalled();
    expect((await f.iterator.next()).value).toEqual({ type: "invoice.snapshot", data: partial });
  });

  it("retains notifications received while refreshing", async () => {
    const f = await open();
    f.getSnapshot
      .mockImplementationOnce(async () => {
        f.hub.notify(target);
        return openInvoice;
      })
      .mockResolvedValue(partial);
    expect((await f.iterator.next()).value).toEqual({
      type: "invoice.snapshot",
      data: openInvoice,
    });
    expect((await f.iterator.next()).value).toEqual({ type: "invoice.snapshot", data: partial });
  });

  it("coalesces duplicate hints and isolates merchant, mode, resource and ID", async () => {
    const f = await open();
    await f.iterator.next();
    const next = f.iterator.next();
    f.hub.notify({ ...target, merchantId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" });
    f.hub.notify({ ...target, resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" });
    f.hub.notify({ ...target, mode: "live" });
    f.hub.notify({ ...target, resource: "payment" });
    await vi.advanceTimersByTimeAsync(100);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 100; i++) f.hub.notify(target);
    await vi.advanceTimersByTimeAsync(0);
    // One wakeup can resolve the waiter while another remains pending during its read.
    expect(f.getSnapshot.mock.calls.length).toBeLessThanOrEqual(4);
    f.getSnapshot.mockResolvedValue(partial);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "invoice.snapshot", data: partial });
  });

  it.each(["unauthorized", "forbidden", "not_found", "service_unavailable"] as const)(
    "reauthorizes on fallback and safely handles %s",
    async (code) => {
      const f = await open();
      await f.iterator.next();
      f.getSnapshot.mockRejectedValue(new AppError(code, "Private billing diagnostic"));
      const next = f.iterator.next();
      await vi.advanceTimersByTimeAsync(14999);
      expect(f.getSnapshot).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect((await next).value).toEqual({
        type: "invoice.stream.error",
        data: { code: code === "service_unavailable" ? "stream_unavailable" : "access_denied" },
      });
      expect((await f.iterator.next()).done).toBe(true);
      await f.expectClosed();
    },
  );

  it("rejects private fields in refreshed snapshots", async () => {
    const f = await open();
    await f.iterator.next();
    f.getSnapshot.mockResolvedValue({
      ...partial,
      billingDetails: "private",
    } as InvoiceStreamSnapshot);
    const next = f.iterator.next();
    f.hub.notify(target);
    expect((await next).value).toEqual({
      type: "invoice.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it.each([false, true])("releases subscriptions on abort while waiting=%s", async (waiting) => {
    const f = await open();
    await f.iterator.next();
    const next = waiting ? f.iterator.next() : undefined;
    f.controller.abort();
    await f.expectClosed();
    if (next) expect((await next).done).toBe(true);
  });

  it("allocates no watcher for an unused iterator and releases on consumer return", async () => {
    const unused = await open();
    await unused.iterator.return?.();
    expect(unused.subscribe).not.toHaveBeenCalled();
    const used = await open();
    await used.iterator.next();
    await used.iterator.return?.();
    await used.expectClosed();
  });
});
