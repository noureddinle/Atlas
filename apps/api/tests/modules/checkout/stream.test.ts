import type { PublicCheckoutSessionResponse } from "@atlas/contract";
import { PublicCheckoutSessionResponseSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { CheckoutPublicService } from "../../../src/modules/checkout/public.js";
import { createCheckoutStreamService } from "../../../src/modules/checkout/stream.js";

const token = `checkout_${"x".repeat(43)}`;
const at = "2026-11-14T00:00:00.000Z";
const context: AuthContext = {
  principal: {
    kind: "checkout_token",
    checkoutSessionId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
    mode: "test",
  },
};
const target = {
  resource: "checkout_session" as const,
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
  mode: "test" as const,
  resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
};

function reads(publicGet: CheckoutPublicService["publicGet"]) {
  return {
    publicGet,
    async getSnapshot(auth: AuthContext | null, value: string, signal: AbortSignal) {
      return { snapshot: await publicGet(auth, value, signal), target };
    },
  };
}
const initial = PublicCheckoutSessionResponseSchema.parse({
  checkoutSession: {
    status: "open",
    merchantDisplayName: "Synthetic Shop",
    amountMinor: "1000",
    currency: "MAD",
    locale: "fr",
    lineItems: [{ name: "Item", quantity: 1, unitAmountMinor: "1000", imageUrl: null, tax: null }],
    expiresAt: "2099-01-01T00:00:00.000Z",
    completedAt: null,
  },
});
const redirected = {
  checkoutSession: { ...initial.checkoutSession, status: "redirected" as const },
};
const completed = {
  checkoutSession: { ...redirected.checkoutSession, status: "complete" as const, completedAt: at },
};
const outcomes = [
  completed,
  { checkoutSession: { ...initial.checkoutSession, status: "expired", expiresAt: at } },
  { checkoutSession: { ...initial.checkoutSession, status: "canceled" } },
].map((value) => PublicCheckoutSessionResponseSchema.parse(value));

async function open(
  publicGet: CheckoutPublicService["publicGet"],
  controller = new AbortController(),
) {
  const source = await createCheckoutStreamService(reads(publicGet)).publicStream(
    context,
    token,
    controller.signal,
  );
  return { iterator: source[Symbol.asyncIterator](), controller };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(at));
});
afterEach(() => vi.useRealTimers());

describe("public checkout subscriptions", () => {
  it("emits changed snapshots and forwards the same token, principal and cancellation signal on each poll", async () => {
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(redirected)
      .mockResolvedValueOnce(completed);
    const { iterator, controller } = await open(publicGet);
    expect((await iterator.next()).value).toEqual({ type: "checkout.snapshot", data: initial });
    let emitted = false;
    const changed = iterator.next().then((value) => {
      emitted = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(emitted).toBe(false);
    expect(publicGet).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    const event = (await changed).value;
    expect(event).toEqual({ type: "checkout.snapshot", data: redirected });
    expect(JSON.stringify(event)).not.toContain(token);
    const final = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await final).value).toEqual({ type: "checkout.snapshot", data: completed });
    expect((await iterator.next()).done).toBe(true);
    for (const call of publicGet.mock.calls)
      expect(call).toEqual([context, token, controller.signal]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(outcomes)("sends persisted $checkoutSession.status once and closes", async (snapshot) => {
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockResolvedValue(snapshot);
    const { iterator } = await open(publicGet);
    expect((await iterator.next()).value).toEqual({ type: "checkout.snapshot", data: snapshot });
    expect((await iterator.next()).done).toBe(true);
    expect(publicGet).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("continues waiting for a redirected payment after the quote deadline", async () => {
    const waiting = {
      checkoutSession: { ...redirected.checkoutSession, expiresAt: "2026-11-14T00:00:01.000Z" },
    };
    const paid = {
      checkoutSession: {
        ...waiting.checkoutSession,
        status: "complete" as const,
        completedAt: "2026-11-14T00:00:04.000Z",
      },
    };
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(waiting)
      .mockResolvedValueOnce(waiting)
      .mockResolvedValueOnce(paid);
    const { iterator } = await open(publicGet);
    await iterator.next();
    let emitted = false;
    const final = iterator.next().then((value) => {
      emitted = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(emitted).toBe(false);
    expect(publicGet).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await final).value).toEqual({ type: "checkout.snapshot", data: paid });
    expect((await iterator.next()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["unauthorized", "service_unavailable"] as const)(
    "propagates initial %s before opening SSE",
    async (code) => {
      const error = new AppError(code, "Synthetic safe failure");
      const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockRejectedValue(error);
      await expect(open(publicGet)).rejects.toBe(error);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("closes with a safe error when the checkout token stops authorizing access", async () => {
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockRejectedValue(new AppError("unauthorized", `Private diagnostic ${token}`));
    const { iterator } = await open(publicGet);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "checkout.stream.error",
      data: { code: "access_denied" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("redacts unexpected reader failures", async () => {
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockRejectedValue(new Error(`Private SQL diagnostic ${token}`));
    const { iterator } = await open(publicGet);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "checkout.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("rejects a private token accidentally included in a public snapshot", async () => {
    const invalid = { checkoutSession: { ...initial.checkoutSession, checkoutToken: token } };
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(invalid);
    const { iterator } = await open(publicGet);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "checkout.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("does not read when already cancelled", async () => {
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>();
    const controller = new AbortController();
    controller.abort();
    await expect(open(publicGet, controller)).rejects.toThrow();
    expect(publicGet).not.toHaveBeenCalled();
  });

  it("withholds the first snapshot when cancelled before iteration", async () => {
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockResolvedValue(initial);
    const { iterator, controller } = await open(publicGet);
    controller.abort();
    expect((await iterator.next()).done).toBe(true);
    expect(publicGet).toHaveBeenCalledTimes(1);
  });

  it("cancels waiting without another lookup", async () => {
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockResolvedValue(initial);
    const { iterator, controller } = await open(publicGet);
    await iterator.next();
    const next = iterator.next();
    controller.abort();
    expect((await next).done).toBe(true);
    expect(publicGet).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds a cancelled initial read before returning an iterator", async () => {
    const controller = new AbortController();
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockImplementation(async () => {
      controller.abort();
      return initial;
    });
    await expect(open(publicGet, controller)).rejects.toThrow();
  });

  it("withholds a late poll result after cancellation", async () => {
    let resolveRead!: (snapshot: PublicCheckoutSessionResponse) => void;
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRead = resolve;
          }),
      );
    const { iterator, controller } = await open(publicGet);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    controller.abort();
    resolveRead(completed);
    expect((await next).done).toBe(true);
  });

  it("does not poll after the consumer returns", async () => {
    const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockResolvedValue(initial);
    const { iterator } = await open(publicGet);
    await iterator.next();
    await iterator.return?.();
    await vi.advanceTimersByTimeAsync(4000);
    expect(publicGet).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reconnects through the same service using the latest public snapshot", async () => {
    const publicGet = vi
      .fn<CheckoutPublicService["publicGet"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(completed);
    const service = createCheckoutStreamService(reads(publicGet));
    const first = (await service.publicStream(context, token, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await first.next()).value).toEqual({ type: "checkout.snapshot", data: initial });
    await first.return?.();
    const second = (await service.publicStream(context, token, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await second.next()).value).toEqual({ type: "checkout.snapshot", data: completed });
    expect((await second.next()).done).toBe(true);
  });
});
