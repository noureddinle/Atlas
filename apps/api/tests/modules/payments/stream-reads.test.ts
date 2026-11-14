import type { DatabaseClient } from "@software/db";
import { ResourceChangeHub } from "@software/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredPaymentsService } from "../../../src/bootstrap/payments.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { createPaymentStreamReadService } from "../../../src/modules/payments/reads.js";
import { createPaymentsService } from "../../../src/modules/payments/service.js";

const mocks = vi.hoisted(() => ({
  findActiveUserSessionById: vi.fn(),
  findActiveApiKeyByHash: vi.fn(),
  findUserById: vi.fn(),
  findMerchantForUser: vi.fn(),
  findPaymentById: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const paymentId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000004";
const walletId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000005";
const apiKeyId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000006";
const at = new Date("2026-11-14T00:00:00.000Z");
const user = { id: userId, disabled_at: null, email_verified_at: at };
const apiKey = {
  id: apiKeyId,
  merchant_id: merchantId,
  mode: "test",
  permissions: ["payments:read"],
};
const sessionContext = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId, mode: "test", role: "owner" },
} as AuthContext;
const apiKeyContext = {
  principal: { kind: "api_key", apiKey, keyHash: "a".repeat(64) },
  merchant: { merchantId, mode: "test" },
} as AuthContext;
const storedPayment = {
  id: paymentId,
  merchant_id: merchantId,
  wallet_id: walletId,
  customer_id: null,
  payment_link_id: null,
  invoice_id: null,
  mode: "test",
  status: "pending",
  amount_minor: 9_007_199_254_740_993n,
  amount_refunded_minor: 0n,
  currency: "MAD",
  order_ref: "synthetic-order",
  failure_code: null,
  succeeded_at: null,
  created_at: at,
  updated_at: at,
  version: 1,
  provider_payload: "private-provider-data",
};
const service = createPaymentStreamReadService({ db: {} as DatabaseClient });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findActiveUserSessionById.mockResolvedValue({ id: sessionId });
  mocks.findActiveApiKeyByHash.mockResolvedValue(apiKey);
  mocks.findUserById.mockResolvedValue(user);
  mocks.findMerchantForUser.mockResolvedValue({ membership_role: "owner" });
  mocks.findPaymentById.mockResolvedValue(storedPayment);
});

describe("payment stream reads", () => {
  it.each(["module", "bootstrap"])(
    "%s forwards notifications and reauthorizes before exposing the new outcome",
    async (layer) => {
      const hub = new ResourceChangeHub();
      const subscribe = vi.spyOn(hub, "subscribe");
      const enqueueProcessing = vi.fn();
      const options = { db: {} as DatabaseClient, changes: hub };
      const send = vi.fn();
      const composed =
        layer === "bootstrap"
          ? createConfiguredPaymentsService({ ...options, queue: { send } })
          : createPaymentsService({ ...options, enqueueProcessing });
      const controller = new AbortController();
      const events = await composed.stream(sessionContext, paymentId, controller.signal);
      const iterator = events[Symbol.asyncIterator]();
      try {
        expect((await iterator.next()).value).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { id: paymentId, status: "pending" } },
        });
        const target = {
          resource: "payment" as const,
          merchantId,
          mode: "test" as const,
          resourceId: paymentId,
        };
        expect(subscribe).toHaveBeenCalledExactlyOnceWith(target);
        expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
        mocks.findPaymentById.mockResolvedValue({
          ...storedPayment,
          status: "succeeded",
          succeeded_at: at,
          version: 2,
        });
        const next = iterator.next();
        hub.notify(target);
        const completed = await next;
        expect(completed.value).toMatchObject({
          type: "payment.snapshot",
          data: { payment: { status: "succeeded", version: 2, amountMinor: "9007199254740993" } },
        });
        expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(3);
        expect(mocks.findUserById).toHaveBeenCalledTimes(3);
        expect(mocks.findMerchantForUser).toHaveBeenCalledTimes(3);
        expect(JSON.stringify(completed.value)).not.toContain("private-provider-data");
        expect((await iterator.next()).done).toBe(true);
        expect(enqueueProcessing).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
      } finally {
        controller.abort();
        await iterator.return?.();
        hub.close();
      }
    },
  );

  it("composes the fresh reader into the public payment service without enqueueing work", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createPaymentsService({ db: {} as DatabaseClient, enqueueProcessing });
    const controller = new AbortController();
    const events = await composed.stream(sessionContext, paymentId, controller.signal);
    const iterator = events[Symbol.asyncIterator]();
    try {
      expect((await iterator.next()).value).toMatchObject({
        type: "payment.snapshot",
        data: { payment: { id: paymentId, status: "pending", amountMinor: "9007199254740993" } },
      });
      expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
        expect.anything(),
        userId,
        sessionId,
      );
      expect(mocks.findPaymentById).toHaveBeenCalledWith(expect.anything(), {
        merchant_id: merchantId,
        mode: "test",
        payment_id: paymentId,
      });
      controller.abort();
      expect((await iterator.next()).done).toBe(true);
      expect(mocks.findPaymentById).toHaveBeenCalledTimes(1);
      expect(enqueueProcessing).not.toHaveBeenCalled();
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });

  it("rejects a revoked session through the composed stream before returning an iterator", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createPaymentsService({ db: {} as DatabaseClient, enqueueProcessing });
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(
      composed.stream(sessionContext, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });

  it("checks the active session and fresh merchant access before returning a public snapshot", async () => {
    const snapshot = await service.getSnapshot(
      sessionContext,
      paymentId,
      new AbortController().signal,
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
      expect.anything(),
      userId,
      sessionId,
    );
    expect(mocks.findUserById).toHaveBeenCalledWith(expect.anything(), userId);
    expect(mocks.findMerchantForUser).toHaveBeenCalledWith(expect.anything(), merchantId, userId);
    expect(mocks.findPaymentById).toHaveBeenCalledWith(expect.anything(), {
      merchant_id: merchantId,
      mode: "test",
      payment_id: paymentId,
    });
    expect(snapshot.payment).toMatchObject({ id: paymentId, amountMinor: "9007199254740993" });
    expect(JSON.stringify(snapshot)).not.toContain("private-provider-data");
  });

  it("rejects a revoked or expired session on the next poll before reading payment data", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(sessionContext, paymentId, signal);
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(service.getSnapshot(sessionContext, paymentId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
    expect(mocks.findPaymentById).toHaveBeenCalledTimes(1);
  });

  it("rechecks API-key validity and permission on each poll", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(apiKeyContext, paymentId, signal);
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledWith(expect.anything(), {
      key_hash: "a".repeat(64),
      mode: "test",
      required_permission: "payments:read",
    });
    mocks.findActiveApiKeyByHash.mockResolvedValue(undefined);
    await expect(service.getSnapshot(apiKeyContext, paymentId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledTimes(2);
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findPaymentById).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...user, disabled_at: at }, "unauthorized"],
    [{ ...user, email_verified_at: null }, "forbidden"],
  ])("rejects user access changes before reading the payment", async (currentUser, code) => {
    mocks.findUserById.mockResolvedValue(currentUser);
    await expect(
      service.getSnapshot(sessionContext, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", code);
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("rejects removed merchant membership before reading the payment", async () => {
    mocks.findMerchantForUser.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("rejects an API key bound to a different merchant", async () => {
    mocks.findActiveApiKeyByHash.mockResolvedValue({ ...apiKey, merchant_id: walletId });
    await expect(
      service.getSnapshot(apiKeyContext, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("returns not found for a payment outside the authorized scope", async () => {
    mocks.findPaymentById.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("requires authentication before any repository reads", async () => {
    await expect(
      service.getSnapshot(null, paymentId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("does not read after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      service.getSnapshot(sessionContext, paymentId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("stops before authorization when cancelled during the session lookup", async () => {
    const controller = new AbortController();
    mocks.findActiveUserSessionById.mockImplementationOnce(async () => {
      controller.abort();
      return { id: sessionId };
    });
    await expect(
      service.getSnapshot(sessionContext, paymentId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findUserById).not.toHaveBeenCalled();
    expect(mocks.findPaymentById).not.toHaveBeenCalled();
  });

  it("withholds payment data when cancelled during the lookup", async () => {
    const controller = new AbortController();
    mocks.findPaymentById.mockImplementationOnce(async () => {
      controller.abort();
      return storedPayment;
    });
    await expect(
      service.getSnapshot(sessionContext, paymentId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findPaymentById).toHaveBeenCalledTimes(1);
  });
});
