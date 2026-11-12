import {
  type DatabaseClient,
  type DatabaseTransaction,
  InvoiceError,
  type Subscription,
} from "@software/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSubscriptionsWorkflow } from "../../../src/modules/subscriptions/workflow.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  scope: vi.fn(),
  cancelDue: vi.fn(),
  claim: vi.fn(),
  merchant: vi.fn(),
  current: vi.fn(),
  reschedule: vi.fn(),
  process: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  withTransaction: mocks.withTransaction,
  lockNextDueSubscriptionScope: mocks.scope,
  lockDueSubscriptions: mocks.claim,
  lockMerchantById: mocks.merchant,
  lockSubscriptionById: mocks.current,
  changeSubscriptionStatus: mocks.reschedule,
}));

vi.mock("../../../src/modules/subscriptions/cancellation.js", () => ({
  cancelDueSubscriptions: mocks.cancelDue,
}));

const db = {} as DatabaseClient;
const now = new Date("2026-11-12T10:00:00.000Z");
const anchor = new Date("2026-11-01T10:00:00.000Z");
const end = new Date("2026-12-01T10:00:00.000Z");
const id = (value: number) =>
  "00000000-0000-4000-8000-" + value.toString().padStart(12, "0");

const subscription: Subscription = {
  id: id(3),
  merchant_id: id(1),
  mode: "test",
  customer_id: id(2),
  price_id: id(4),
  currency: "MAD",
  quantity: 1,
  status: "pending",
  billing_anchor_at: anchor,
  current_period_start: anchor,
  current_period_end: end,
  next_invoice_at: anchor,
  cancel_at_period_end: false,
  canceled_at: null,
  metadata: {},
  created_at: anchor,
  updated_at: anchor,
};

const scope = {
  merchant_id: subscription.merchant_id,
  mode: subscription.mode,
};
const target = { ...scope, subscription_id: subscription.id };
const processed = {
  outcome: "waiting" as const,
  invoicesCreated: 1,
  invoicesIssued: 1,
  periodsAdvanced: 0,
};
const transactions: DatabaseTransaction[] = [];
const boundaries: string[] = [];

function createWorkflow() {
  return createSubscriptionsWorkflow({
    db,
    processor: { process: mocks.process },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  transactions.length = 0;
  boundaries.length = 0;

  mocks.withTransaction.mockImplementation(
    async (
      _db: DatabaseClient,
      work: (trx: DatabaseTransaction) => Promise<unknown>,
    ) => {
      const trx = {
        selectNoFrom: () => ({
          executeTakeFirstOrThrow: async () => ({ now }),
        }),
      } as unknown as DatabaseTransaction;
      const index = transactions.push(trx);

      try {
        const result = await work(trx);
        boundaries.push("resolved:" + index);
        return result;
      } catch (error) {
        boundaries.push("rejected:" + index);
        throw error;
      }
    },
  );

  mocks.scope.mockResolvedValue(scope);
  mocks.cancelDue.mockResolvedValue({ canceledCount: 0, batchFull: false });
  mocks.claim.mockResolvedValue([subscription]);
  mocks.merchant.mockResolvedValue({ id: subscription.merchant_id });
  mocks.current.mockResolvedValue(subscription);
  mocks.reschedule.mockResolvedValue(subscription);
  mocks.process.mockResolvedValue(processed);
});

describe("subscription workflow with mocked transactions", () => {
  it("returns idle when no scope is due", async () => {
    mocks.scope.mockResolvedValue(undefined);

    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "idle",
    });

    expect(mocks.cancelDue).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.process).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["resolved:1"]);
  });

  it("returns idle when the locked scope has no billable subscription", async () => {
    mocks.claim.mockResolvedValue([]);

    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "idle",
    });

    expect(mocks.process).not.toHaveBeenCalled();
    expect(mocks.reschedule).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["resolved:1"]);
  });

  it("handles due cancellation before claiming billing work", async () => {
    mocks.cancelDue.mockResolvedValue({ canceledCount: 1, batchFull: true });

    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "processed",
      target: null,
      result: {
        outcome: "canceled",
        invoicesCreated: 0,
        invoicesIssued: 0,
        periodsAdvanced: 0,
      },
    });

    expect(mocks.cancelDue).toHaveBeenCalledWith(
      transactions[0],
      { ...scope, as_of: now, limit: 1 },
      undefined,
    );
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.process).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["resolved:1"]);
  });

  it("uses the claimed transaction and database clock for processing", async () => {
    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "processed",
      target,
      result: processed,
    });

    expect(mocks.scope).toHaveBeenCalledWith(transactions[0], { as_of: now });
    expect(mocks.claim).toHaveBeenCalledWith(transactions[0], {
      ...scope,
      as_of: now,
      limit: 1,
    });
    expect(mocks.process).toHaveBeenCalledWith(
      transactions[0],
      target,
      now,
      undefined,
    );
    expect(mocks.reschedule).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["resolved:1"]);
  });

  it("schedules a retry only after the processing transaction rejects", async () => {
    mocks.process.mockRejectedValue(new InvoiceError("price_not_eligible"));
    mocks.reschedule.mockImplementation(async () => {
      expect(boundaries).toEqual(["rejected:1"]);
      return subscription;
    });

    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "retry_scheduled",
      target,
      errorCode: "invoice_price_not_eligible",
    });

    expect(transactions).toHaveLength(2);
    expect(transactions[1]).not.toBe(transactions[0]);
    expect(mocks.merchant).toHaveBeenCalledWith(
      transactions[1],
      subscription.merchant_id,
    );
    expect(mocks.current).toHaveBeenCalledWith(transactions[1], target);
    expect(mocks.merchant).toHaveBeenCalledBefore(mocks.current);
    expect(mocks.reschedule).toHaveBeenCalledWith(transactions[1], {
      ...target,
      status: "pending",
      next_invoice_at: new Date("2026-11-12T10:05:00.000Z"),
      actor: { kind: "system", name: "scheduler" },
    });
    expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
  });

  it.each([
    {
      label: "status changed",
      current: { ...subscription, status: "paused" } satisfies Subscription,
    },
    {
      label: "updated timestamp changed",
      current: { ...subscription, updated_at: now } satisfies Subscription,
    },
    {
      label: "quantity changed",
      current: { ...subscription, quantity: 2 } satisfies Subscription,
    },
  ])("preserves newer state when $label", async ({ current }) => {
    mocks.process.mockRejectedValue(new Error("synthetic processing failure"));
    mocks.current.mockResolvedValue(current);

    await expect(createWorkflow().processNext()).resolves.toEqual({
      status: "stale",
      target,
      errorCode: "subscription_processing_failed",
    });

    expect(mocks.reschedule).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
  });

  it("propagates a failure before a subscription is claimed", async () => {
    const failure = new Error("synthetic scope query failure");
    mocks.scope.mockRejectedValue(failure);

    await expect(createWorkflow().processNext()).rejects.toBe(failure);

    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.reschedule).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["rejected:1"]);
  });

  it("propagates cancellation without scheduling a retry", async () => {
    const controller = new AbortController();
    const reason = new Error("synthetic worker shutdown");
    mocks.process.mockImplementation(async () => {
      controller.abort(reason);
      throw reason;
    });

    await expect(
      createWorkflow().processNext(controller.signal),
    ).rejects.toBe(reason);

    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.reschedule).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["rejected:1"]);
  });

  it("propagates failure to persist the retry", async () => {
    const failure = new Error("synthetic retry write failure");
    mocks.process.mockRejectedValue(new RangeError("synthetic billing failure"));
    mocks.reschedule.mockRejectedValue(failure);

    await expect(createWorkflow().processNext()).rejects.toBe(failure);

    expect(boundaries).toEqual(["rejected:1", "rejected:2"]);
  });
});
