import type { PaymentCallbackVerification } from "@software/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
  MAX_CALLBACK_BODY_BYTES,
  type Payment,
} from "@software/db";
import type { PaymentGateway } from "@software/gateways";
import { AppError } from "@software/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentCallbacksService } from "../../../src/modules/callbacks/index.js";

const mocks = vi.hoisted(() => ({
  depth: 0,
  trx: { transaction: "synthetic" },
  findPaymentForCallback: vi.fn(),
  recordPaymentProviderCallback: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  withTransaction: async (_db: unknown, fn: (trx: unknown) => Promise<unknown>) => {
    mocks.depth++;
    try {
      return await fn(mocks.trx);
    } finally {
      mocks.depth--;
    }
  },
  findPaymentForCallback: mocks.findPaymentForCallback,
  recordPaymentProviderCallback: mocks.recordPaymentProviderCallback,
}));

const paymentId = "00000000-0000-4000-8000-000000000001";
const payment = {
  id: paymentId,
  order_ref: "ord_synthetic_1",
  payment_provider_id: 7,
  merchant_payment_provider_account_id: "00000000-0000-4000-8000-000000000002",
} as Payment;
const headers = { "content-type": "application/x-www-form-urlencoded", "x-signature": "sig" };
const rawBody = "oid=ord_synthetic_1&amount=10.00&HASH=a%2Bb%3D";
const verified = (orderRef = payment.order_ref): PaymentCallbackVerification => ({
  kind: "verified",
  callback: {
    version: 1,
    dedupeKey: `${orderRef}:00:txn-1`,
    orderRef,
    amountMinor: "1000",
    currency: "MAD",
    providerTransactionReference: null,
    status: "pending",
  },
});
const stored = (duplicate = false, payloadMatches = true) => ({
  callback: { id: 42n },
  duplicate,
  payload_matches: payloadMatches,
});

function setup() {
  const verifyCallback = vi.fn<PaymentGateway["verifyCallback"]>(async () => verified());
  const gateway: PaymentGateway = {
    createPayment: vi.fn(),
    recoverPayment: vi.fn(),
    verifyCallback,
    refund: vi.fn(),
  };
  const resolveGateway = vi.fn(async (_payment: Payment) => gateway);
  const enqueued: { trx: DatabaseTransaction; depth: number }[] = [];
  const enqueueProcessing = vi.fn(async (trx: DatabaseTransaction) => {
    enqueued.push({ trx, depth: mocks.depth });
  });
  const service = createPaymentCallbacksService({
    db: {} as DatabaseClient,
    resolveGateway,
    enqueueProcessing,
  });
  const receive = (body: Buffer = Buffer.from(rawBody), id = paymentId) =>
    service.receive(id, body, headers);
  return { receive, verifyCallback, resolveGateway, enqueueProcessing, enqueued };
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AppError);
  return (error as AppError).code;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.depth = 0;
  mocks.findPaymentForCallback.mockResolvedValue(payment);
  mocks.recordPaymentProviderCallback.mockImplementation(async () => {
    expect(mocks.depth).toBeGreaterThan(0);
    return stored();
  });
});

describe("payment callback receipts", () => {
  it("rejects a malformed payment id before any lookup", async () => {
    const { receive, resolveGateway } = setup();

    expect(await errorCode(receive(Buffer.from(rawBody), "not-a-uuid"))).toBe("validation_error");
    expect(mocks.findPaymentForCallback).not.toHaveBeenCalled();
    expect(resolveGateway).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid UTF-8", Buffer.from([0x6f, 0x69, 0x64, 0xff, 0xfe])],
    ["an oversized body", Buffer.alloc(MAX_CALLBACK_BODY_BYTES + 1, 0x61)],
  ])("rejects %s before any lookup", async (_case, body) => {
    const { receive } = setup();

    expect(await errorCode(receive(body))).toBe("validation_error");
    expect(mocks.findPaymentForCallback).not.toHaveBeenCalled();
  });

  it("returns not_found for an unknown payment", async () => {
    mocks.findPaymentForCallback.mockResolvedValue(undefined);
    const { receive, resolveGateway } = setup();

    expect(await errorCode(receive())).toBe("not_found");
    expect(resolveGateway).not.toHaveBeenCalled();
  });

  it("fails closed when the payment has no provider account to verify with", async () => {
    mocks.findPaymentForCallback.mockResolvedValue({
      ...payment,
      merchant_payment_provider_account_id: null,
    });
    const { receive, resolveGateway } = setup();

    expect(await errorCode(receive())).toBe("service_unavailable");
    expect(resolveGateway).not.toHaveBeenCalled();
  });

  it("verifies the exact raw body and headers with the payment's own gateway", async () => {
    const { receive, resolveGateway, verifyCallback } = setup();

    await receive();

    expect(mocks.findPaymentForCallback).toHaveBeenCalledWith(expect.anything(), paymentId);
    expect(resolveGateway).toHaveBeenCalledWith(payment);
    expect(verifyCallback).toHaveBeenCalledWith(rawBody, headers);
  });

  it.each([
    ["gateway resolution", "resolve"],
    ["signature verification", "verify"],
  ])("maps a %s failure to service_unavailable without storing", async (_case, failing) => {
    const { receive, resolveGateway, verifyCallback } = setup();
    if (failing === "resolve") resolveGateway.mockRejectedValue(new Error("provider down"));
    else verifyCallback.mockRejectedValue(new Error("provider down"));

    expect(await errorCode(receive())).toBe("service_unavailable");
    expect(mocks.recordPaymentProviderCallback).not.toHaveBeenCalled();
  });

  it("rejects a gateway result that violates the contract without storing", async () => {
    const { receive, verifyCallback } = setup();
    verifyCallback.mockResolvedValue({ kind: "verified" } as PaymentCallbackVerification);

    expect(await errorCode(receive())).toBe("gateway_error");
    expect(mocks.recordPaymentProviderCallback).not.toHaveBeenCalled();
  });

  it("stores a verified callback and enqueues processing in the same transaction", async () => {
    const { receive, enqueued } = setup();

    await expect(receive()).resolves.toEqual({
      callbackId: "42",
      outcome: "verified",
      duplicate: false,
    });
    expect(mocks.recordPaymentProviderCallback).toHaveBeenCalledWith(mocks.trx, {
      payment_provider_id: payment.payment_provider_id,
      payment_id: payment.id,
      raw_body: rawBody,
      verification: verified(),
    });
    expect(enqueued).toEqual([{ trx: mocks.trx, depth: 1 }]);
  });

  it("downgrades a verified callback for another order to invalid_payload", async () => {
    const { receive, verifyCallback, enqueueProcessing } = setup();
    verifyCallback.mockResolvedValue(verified("ord_someone_else"));

    await expect(receive()).resolves.toMatchObject({ outcome: "invalid_payload" });
    expect(mocks.recordPaymentProviderCallback).toHaveBeenCalledWith(
      mocks.trx,
      expect.objectContaining({ verification: { kind: "invalid_payload", signatureValid: true } }),
    );
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });

  it.each([
    { kind: "invalid_signature" },
    { kind: "invalid_payload", signatureValid: false },
    { kind: "invalid_payload", signatureValid: true },
    { kind: "unsupported_event", signatureValid: false },
    { kind: "unsupported_event", signatureValid: true },
  ] satisfies PaymentCallbackVerification[])(
    "records %j without enqueuing processing",
    async (verification) => {
      const { receive, verifyCallback, enqueueProcessing } = setup();
      verifyCallback.mockResolvedValue(verification);

      await expect(receive()).resolves.toMatchObject({
        outcome: verification.kind,
        duplicate: false,
      });
      expect(mocks.recordPaymentProviderCallback).toHaveBeenCalledWith(
        mocks.trx,
        expect.objectContaining({ verification }),
      );
      expect(enqueueProcessing).not.toHaveBeenCalled();
    },
  );

  it.each(["invalid_payload", "unsupported_event"] as const)(
    "rejects a %s adapter result that omits authentication status",
    async (kind) => {
      const { receive, verifyCallback, enqueueProcessing } = setup();
      verifyCallback.mockResolvedValue({ kind } as PaymentCallbackVerification);

      expect(await errorCode(receive())).toBe("gateway_error");
      expect(mocks.recordPaymentProviderCallback).not.toHaveBeenCalled();
      expect(enqueueProcessing).not.toHaveBeenCalled();
    },
  );

  it("acknowledges a provider retry without enqueuing it again", async () => {
    mocks.recordPaymentProviderCallback.mockResolvedValue(stored(true));
    const { receive, enqueueProcessing } = setup();

    await expect(receive()).resolves.toEqual({
      callbackId: "42",
      outcome: "verified",
      duplicate: true,
    });
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });

  it("rejects a retry whose payload conflicts with the stored callback", async () => {
    mocks.recordPaymentProviderCallback.mockResolvedValue(stored(true, false));
    const { receive, enqueueProcessing } = setup();

    expect(await errorCode(receive())).toBe("conflict");
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });
});
