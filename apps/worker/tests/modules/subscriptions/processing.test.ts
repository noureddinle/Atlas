import type { DatabaseTransaction, Invoice, Price, Subscription } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSubscriptionsProcessor } from "../../../src/modules/subscriptions/processing.js";

const mocks = vi.hoisted(() => ({
  merchant: vi.fn(),
  subscription: vi.fn(),
  activate: vi.fn(),
  advance: vi.fn(),
  cancel: vi.fn(),
  changeStatus: vi.fn(),
  price: vi.fn(),
  issue: vi.fn(),
  outbox: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  lockMerchantById: mocks.merchant,
  lockSubscriptionById: mocks.subscription,
  activateSubscriptionFromInvoice: mocks.activate,
  advanceSubscriptionPeriod: mocks.advance,
  cancelSubscription: mocks.cancel,
  changeSubscriptionStatus: mocks.changeStatus,
  findMerchantPriceById: mocks.price,
  appendOutboxEvent: mocks.outbox,
}));

vi.mock("../../../src/modules/subscriptions/invoice.js", () => ({
  createSubscriptionInvoiceIssuer: () => ({
    issueCurrentPeriod: mocks.issue,
  }),
}));

const id = (value: number) => `00000000-0000-4000-8000-${value.toString().padStart(12, "0")}`;

const anchor = new Date("2025-12-31T10:00:00.000Z");
const start = new Date("2026-01-31T10:00:00.000Z");
const end = new Date("2026-02-28T10:00:00.000Z");
const nextEnd = new Date("2026-03-31T10:00:00.000Z");
const trx = {} as DatabaseTransaction;

const subscription: Subscription = {
  tax_calculation: "manual",
  default_tax_rate_id: null,
  id: id(5),
  merchant_id: id(1),
  customer_id: id(2),
  price_id: id(4),
  currency: "MAD",
  quantity: 1,
  status: "active",
  billing_anchor_at: anchor,
  current_period_start: start,
  current_period_end: end,
  next_invoice_at: end,
  cancel_at_period_end: false,
  canceled_at: null,
  metadata: {},
  created_at: anchor,
  updated_at: start,
};

const price: Price = {
  id: subscription.price_id,
  product_id: id(3),
  plan_id: null,
  merchant_id: subscription.merchant_id,
  currency: subscription.currency,
  unit_amount_minor: 1000n,
  pricing_type: "recurring",
  billing_interval: "month",
  interval_count: 1,
  active: true,
  metadata: {},
  created_at: anchor,
  updated_at: anchor,
};

const renewal: Subscription = {
  ...subscription,
  current_period_start: end,
  current_period_end: nextEnd,
  next_invoice_at: nextEnd,
  updated_at: end,
};

const target = {
  merchant_id: subscription.merchant_id,
  subscription_id: subscription.id,
};

function invoiceFor(current: Subscription, overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: id(6),
    merchant_id: current.merchant_id,
    customer_id: current.customer_id,
    currency: current.currency,
    number: "INV-000002",
    status: "open",
    subtotal_minor: 1000n,
    discount_minor: 0n,
    tax_minor: 0n,
    tax_calculation: "manual",
    default_tax_rate_id: null,
    issuer_vat_status: null,
    inclusive_tax_minor: 0n,
    total_minor: 1000n,
    period_start: current.current_period_start,
    period_end: current.current_period_end,
    due_at: null,
    issued_at: current.current_period_start,
    paid_at: null,
    voided_at: null,
    subscription_id: current.id,
    subscription_price_id: current.price_id,
    subscription_quantity: current.quantity,
    metadata: {},
    created_at: current.current_period_start,
    updated_at: current.current_period_start,
    ...overrides,
  };
}

function createProcessor() {
  return createSubscriptionsProcessor({
    encryption: { encrypt: vi.fn(), decrypt: vi.fn() },
    prepareInvoiceDetails: vi.fn(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.merchant.mockResolvedValue({ id: subscription.merchant_id });
  mocks.subscription.mockResolvedValue(subscription);
  mocks.activate.mockResolvedValue(subscription);
  mocks.advance.mockResolvedValue(renewal);
  mocks.cancel.mockResolvedValue({
    ...subscription,
    status: "canceled",
    canceled_at: end,
    next_invoice_at: null,
    cancel_at_period_end: false,
  });
  mocks.changeStatus.mockImplementation(async (_trx, input: Partial<Subscription>) => ({
    ...subscription,
    ...input,
  }));
  mocks.price.mockResolvedValue(price);
  mocks.issue.mockResolvedValue({
    invoice: invoiceFor(subscription),
    created: false,
    issued: false,
  });
});

describe("subscription billing policy with mocked repositories", () => {
  it("keeps the first unpaid subscription pending", async () => {
    const pending: Subscription = {
      ...subscription,
      status: "pending",
      billing_anchor_at: start,
      created_at: start,
      next_invoice_at: start,
    };
    mocks.subscription.mockResolvedValue(pending);
    mocks.issue.mockResolvedValue({
      invoice: invoiceFor(pending),
      created: false,
      issued: false,
    });

    const result = await createProcessor().process(trx, target, start);

    expect(result.outcome).toBe("waiting");
    expect(mocks.activate).not.toHaveBeenCalled();
    expect(mocks.advance).not.toHaveBeenCalled();
    expect(mocks.changeStatus).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({ status: "pending", next_invoice_at: end }),
    );
    expect(mocks.outbox).not.toHaveBeenCalled();
  });

  it("holds an unpaid renewal in its current period", async () => {
    const result = await createProcessor().process(trx, target, end);

    expect(result.outcome).toBe("waiting");
    expect(result.periodsAdvanced).toBe(0);
    expect(mocks.advance).not.toHaveBeenCalled();
    expect(mocks.issue).toHaveBeenCalledTimes(1);
    expect(mocks.changeStatus).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({
        status: "past_due",
        next_invoice_at: new Date("2026-03-01T10:00:00.000Z"),
      }),
    );
    expect(mocks.outbox).toHaveBeenCalledExactlyOnceWith(
      trx,
      expect.objectContaining({
        type: "subscription.past_due",
        data: {
          subscription: expect.objectContaining({ id: subscription.id, status: "past_due" }),
        },
      }),
    );
  });

  it("does not emit a second past-due event when the same unpaid period is checked again", async () => {
    mocks.subscription.mockResolvedValue({ ...subscription, status: "past_due" });
    expect(await createProcessor().process(trx, target, end)).toMatchObject({ outcome: "waiting" });
    expect(mocks.outbox).not.toHaveBeenCalled();
  });

  it("waits for the period boundary even when its invoice is paid", async () => {
    const asOf = new Date("2026-02-15T10:00:00.000Z");
    const current = { ...subscription, next_invoice_at: asOf };
    mocks.subscription.mockResolvedValue(current);
    mocks.activate.mockResolvedValue(current);
    mocks.issue.mockResolvedValue({
      invoice: invoiceFor(current, { status: "paid", paid_at: asOf, updated_at: asOf }),
      created: false,
      issued: false,
    });

    const result = await createProcessor().process(trx, target, asOf);

    expect(result.outcome).toBe("scheduled");
    expect(mocks.advance).not.toHaveBeenCalled();
    expect(mocks.issue).toHaveBeenCalledTimes(1);
    expect(mocks.changeStatus).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({ next_invoice_at: end }),
    );
  });

  it("renews a paid period from the original anchor, including an archived price", async () => {
    mocks.price.mockResolvedValue({ ...price, active: false });
    mocks.issue
      .mockResolvedValueOnce({
        invoice: invoiceFor(subscription, { status: "paid", paid_at: end, updated_at: end }),
        created: false,
        issued: false,
      })
      .mockResolvedValueOnce({
        invoice: invoiceFor(renewal, { id: id(7), number: "INV-000003" }),
        created: true,
        issued: true,
      });

    const result = await createProcessor().process(trx, target, end);

    expect(result).toEqual({
      outcome: "waiting",
      invoicesCreated: 1,
      invoicesIssued: 1,
      periodsAdvanced: 1,
    });
    expect(mocks.advance).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({
        expected_period_start: start,
        current_period_end: nextEnd,
        next_invoice_at: nextEnd,
      }),
    );
    expect(mocks.issue).toHaveBeenLastCalledWith(trx, renewal, undefined);
  });

  it("accepts a zero-total first invoice as paid without advancing early", async () => {
    const pending: Subscription = {
      ...subscription,
      status: "pending",
      billing_anchor_at: start,
      created_at: start,
      next_invoice_at: start,
    };
    mocks.subscription.mockResolvedValue(pending);
    mocks.activate.mockResolvedValue({ ...pending, status: "active", next_invoice_at: end });
    mocks.issue.mockResolvedValue({
      invoice: invoiceFor(pending, {
        status: "paid",
        discount_minor: 1000n,
        total_minor: 0n,
        paid_at: start,
      }),
      created: true,
      issued: true,
    });

    const result = await createProcessor().process(trx, target, start);

    expect(result).toEqual({
      outcome: "scheduled",
      invoicesCreated: 1,
      invoicesIssued: 1,
      periodsAdvanced: 0,
    });
    expect(mocks.activate).toHaveBeenCalled();
    expect(mocks.advance).not.toHaveBeenCalled();
  });

  it("keeps a voided period closed", async () => {
    mocks.issue.mockResolvedValue({
      invoice: invoiceFor(subscription, { status: "void", voided_at: end, updated_at: end }),
      created: false,
      issued: false,
    });

    const result = await createProcessor().process(trx, target, end);

    expect(result.outcome).toBe("void");
    expect(result.invoicesCreated).toBe(0);
    expect(mocks.advance).not.toHaveBeenCalled();
    expect(mocks.issue).toHaveBeenCalledTimes(1);
  });

  it("applies scheduled cancellation before invoicing", async () => {
    mocks.subscription.mockResolvedValue({ ...subscription, cancel_at_period_end: true });

    const result = await createProcessor().process(trx, target, end);

    expect(result.outcome).toBe("canceled");
    expect(mocks.cancel).toHaveBeenCalled();
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.advance).not.toHaveBeenCalled();
    expect(mocks.outbox).toHaveBeenCalledExactlyOnceWith(
      trx,
      expect.objectContaining({
        type: "subscription.canceled",
        data: {
          subscription: expect.objectContaining({
            id: subscription.id,
            status: "canceled",
            canceledAt: end.toISOString(),
            nextInvoiceAt: null,
          }),
        },
      }),
    );
  });

  it("propagates a billing event persistence failure so the transaction can roll back", async () => {
    const error = new Error("Outbox unavailable");
    mocks.subscription.mockResolvedValue({ ...subscription, cancel_at_period_end: true });
    mocks.outbox.mockRejectedValueOnce(error);
    await expect(createProcessor().process(trx, target, end)).rejects.toBe(error);
  });

  it.each(["paused", "canceled"] as const)("leaves a %s subscription inactive", async (status) => {
    mocks.subscription.mockResolvedValue({
      ...subscription,
      status,
      next_invoice_at: null,
      canceled_at: status === "canceled" ? end : null,
      updated_at: end,
    });

    const result = await createProcessor().process(trx, target, end);

    expect(result.outcome).toBe("idle");
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.activate).not.toHaveBeenCalled();
    expect(mocks.changeStatus).not.toHaveBeenCalled();
  });
});
