import type { PaymentCallback } from "@software/contract";
import {
  type DatabaseTransaction,
  type Invoice,
  InvoiceError,
  type InvoicePaymentResult,
  type Payment,
  type PaymentProviderCallbackPayload,
} from "@software/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeCallbackFailure } from "../../../src/modules/callbacks/errors.js";
import { processPaymentCallback } from "../../../src/modules/callbacks/processing.js";

const mocks = vi.hoisted(() => ({
  findPaymentForCallback: vi.fn(),
  lockInvoiceContext: vi.fn(),
  lockPaymentById: vi.fn(),
  confirmPaymentSucceeded: vi.fn(),
  confirmPaymentFailed: vi.fn(),
  confirmPaymentCanceled: vi.fn(),
  recordInvoicePayment: vi.fn(),
  findCheckoutSessionByPaymentId: vi.fn(),
  completeCheckoutSession: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const id = (value: number) => "00000000-0000-4000-8000-" + String(value).padStart(12, "0");
const merchantId = id(1);
const paymentId = id(2);
const invoiceId = id(3);
const createdAt = new Date("2026-11-12T09:00:00.000Z");
const capturedAt = new Date("2026-11-12T10:00:00.000Z");
const trx = {} as DatabaseTransaction;

const payment: Payment = {
  id: paymentId,
  merchant_id: merchantId,
  payment_provider_id: 7,
  merchant_payment_provider_account_id: id(5),
  wallet_id: id(6),
  payment_link_id: null,
  invoice_id: invoiceId,
  customer_id: id(4),
  mode: "test",
  status: "pending",
  amount_minor: 1000n,
  amount_refunded_minor: 0n,
  currency: "MAD",
  order_ref: "pay_test_invoice",
  provider_transaction_reference: null,
  failure_code: null,
  succeeded_at: null,
  pending_at: createdAt,
  capture_transaction_id: null,
  confirmed_at: null,
  outcome_source: null,
  created_at: createdAt,
  updated_at: createdAt,
  version: 1,
};

const capturedPayment: Payment = {
  ...payment,
  status: "succeeded",
  provider_transaction_reference: "txn-1",
  succeeded_at: capturedAt,
  capture_transaction_id: id(7),
  outcome_source: "payment_provider_callback",
  updated_at: capturedAt,
  version: 2,
};

const invoice: Invoice = {
  id: invoiceId,
  merchant_id: merchantId,
  mode: "test",
  customer_id: id(4),
  currency: "MAD",
  number: "INV-2026-1",
  status: "open",
  subtotal_minor: 1000n,
  discount_minor: 0n,
  tax_minor: 0n,
  tax_calculation: "manual",
  default_tax_rate_id: null,
  issuer_vat_status: null,
  inclusive_tax_minor: 0n,
  total_minor: 1000n,
  period_start: null,
  period_end: null,
  due_at: null,
  issued_at: createdAt,
  paid_at: null,
  voided_at: null,
  subscription_id: null,
  subscription_price_id: null,
  subscription_quantity: null,
  metadata: {},
  created_at: createdAt,
  updated_at: createdAt,
};

const receipt: InvoicePaymentResult = {
  invoice: { ...invoice, status: "paid", paid_at: capturedAt },
  payment: {
    id: id(8),
    invoice_id: invoiceId,
    payment_id: paymentId,
    merchant_id: merchantId,
    mode: "test",
    currency: "MAD",
    amount_minor: 1000n,
    created_at: capturedAt,
  },
  replayed: false,
};

function makeInbox(
  status: PaymentCallback["status"] = "succeeded",
): PaymentProviderCallbackPayload {
  const fields = {
    version: 1 as const,
    dedupeKey: "callback-1",
    orderRef: payment.order_ref,
    amountMinor: "1000",
    currency: "MAD",
    providerTransactionReference: "txn-1",
  };

  return {
    id: 42n,
    payment_provider_id: payment.payment_provider_id,
    dedupe_key: fields.dedupeKey,
    payment_id: paymentId,
    signature_valid: true,
    body_sha256: "a".repeat(64),
    body_bytes: 100,
    received_at: capturedAt,
    processed_at: null,
    process_error: null,
    attempts: 0,
    next_attempt_at: null,
    normalized_payload:
      status === "succeeded"
        ? { ...fields, status, succeededAt: capturedAt.toISOString() }
        : { ...fields, status },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findPaymentForCallback.mockResolvedValue(payment);
  mocks.lockInvoiceContext.mockResolvedValue({
    ...invoice,
    billing_details_encrypted: null,
  });
  mocks.lockPaymentById.mockResolvedValue(payment);
  mocks.confirmPaymentSucceeded.mockResolvedValue({
    payment: capturedPayment,
    replayed: false,
  });
  mocks.confirmPaymentFailed.mockResolvedValue({
    payment: { ...payment, status: "failed" },
    replayed: false,
  });
  mocks.confirmPaymentCanceled.mockResolvedValue({
    payment: { ...payment, status: "canceled" },
    replayed: false,
  });
  mocks.recordInvoicePayment.mockResolvedValue(receipt);
  mocks.findCheckoutSessionByPaymentId.mockResolvedValue(undefined);
});

describe("invoice payment callbacks", () => {
  it("locks invoice before payment and records the receipt after capture", async () => {
    const result = await processPaymentCallback(trx, makeInbox());

    expect(mocks.lockInvoiceContext).toHaveBeenCalledWith(trx, {
      merchant_id: merchantId,
      mode: "test",
      invoice_id: invoiceId,
    });
    expect(mocks.lockPaymentById).toHaveBeenCalledWith(trx, {
      merchant_id: merchantId,
      mode: "test",
      payment_id: paymentId,
    });
    expect(mocks.confirmPaymentSucceeded).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({
        payment_id: paymentId,
        succeeded_at: capturedAt,
        source: "payment_provider_callback",
      }),
    );
    expect(mocks.recordInvoicePayment).toHaveBeenCalledWith(trx, {
      merchant_id: merchantId,
      mode: "test",
      invoice_id: invoiceId,
      payment_id: paymentId,
      actor: { kind: "system", name: "scheduler" },
    });
    expect(mocks.lockInvoiceContext).toHaveBeenCalledBefore(mocks.lockPaymentById);
    expect(mocks.confirmPaymentSucceeded).toHaveBeenCalledBefore(mocks.recordInvoicePayment);
    expect(mocks.recordInvoicePayment).toHaveBeenCalledBefore(mocks.findCheckoutSessionByPaymentId);
    expect(result.invoicePayment).toBe(receipt);
    expect(result.paymentChanged).toBe(true);
  });

  it("handles a payment without an invoice", async () => {
    const ordinary = { ...payment, invoice_id: null };
    mocks.findPaymentForCallback.mockResolvedValue(ordinary);
    mocks.lockPaymentById.mockResolvedValue(ordinary);
    mocks.confirmPaymentSucceeded.mockResolvedValue({
      payment: { ...capturedPayment, invoice_id: null },
      replayed: false,
    });

    const result = await processPaymentCallback(trx, makeInbox());

    expect(result.invoicePayment).toBeNull();
    expect(mocks.lockInvoiceContext).not.toHaveBeenCalled();
    expect(mocks.recordInvoicePayment).not.toHaveBeenCalled();
  });

  it.each(["pending", "failed", "canceled"] as const)(
    "does not record a receipt for a %s callback",
    async (status) => {
      const result = await processPaymentCallback(trx, makeInbox(status));

      expect(result.invoicePayment).toBeNull();
      expect(mocks.lockInvoiceContext).not.toHaveBeenCalled();
      expect(mocks.recordInvoicePayment).not.toHaveBeenCalled();
      expect(mocks.confirmPaymentSucceeded).not.toHaveBeenCalled();
    },
  );

  it.each(["succeeded", "partially_refunded", "refunded"] as const)(
    "still requests receipt replay when the payment is %s",
    async (status) => {
      const existing: Payment = { ...capturedPayment, status };
      const existingReceipt = { ...receipt, replayed: true };
      mocks.findPaymentForCallback.mockResolvedValue(existing);
      mocks.lockPaymentById.mockResolvedValue(existing);
      mocks.confirmPaymentSucceeded.mockResolvedValue({
        payment: existing,
        replayed: true,
      });
      mocks.recordInvoicePayment.mockResolvedValue(existingReceipt);

      const result = await processPaymentCallback(trx, makeInbox());

      expect(mocks.recordInvoicePayment).toHaveBeenCalledTimes(1);
      expect(result.invoicePayment).toBe(existingReceipt);
      expect(result.paymentChanged).toBe(false);
    },
  );

  it("rejects an invoice binding change before confirmation", async () => {
    mocks.lockPaymentById.mockResolvedValue({ ...payment, invoice_id: id(9) });

    await expect(processPaymentCallback(trx, makeInbox())).rejects.toMatchObject({
      code: "payment_binding_mismatch",
    });
    expect(mocks.confirmPaymentSucceeded).not.toHaveBeenCalled();
    expect(mocks.recordInvoicePayment).not.toHaveBeenCalled();
  });

  it("propagates receipt failure before checkout completion", async () => {
    const failure = new InvoiceError("payment_not_eligible");
    mocks.recordInvoicePayment.mockRejectedValue(failure);

    await expect(processPaymentCallback(trx, makeInbox())).rejects.toBe(failure);

    expect(mocks.findCheckoutSessionByPaymentId).not.toHaveBeenCalled();
    expect(mocks.completeCheckoutSession).not.toHaveBeenCalled();
  });
});

describe("invoice callback failures", () => {
  it.each([
    "merchant_not_found",
    "invoice_not_found",
    "payment_not_eligible",
    "payment_conflict",
  ] as const)("requires review for %s", (code) => {
    expect(describeCallbackFailure(new InvoiceError(code))).toEqual({
      terminal: true,
      code: "invoice_" + code,
    });
  });

  it("keeps database failures retryable", () => {
    const failure = Object.assign(new Error("synthetic deadlock"), { code: "40P01" });

    expect(describeCallbackFailure(failure)).toEqual({
      terminal: false,
      code: "callback_processing_failed",
    });
  });
});
