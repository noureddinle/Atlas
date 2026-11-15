import type { DatabaseClient } from "@software/db";
import { ResourceChangeHub } from "@software/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredRefundsService } from "../../../src/bootstrap/refunds.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { createRefundDtoMapper } from "../../../src/modules/refunds/mappers.js";
import { createRefundStreamReadService } from "../../../src/modules/refunds/reads.js";
import { createRefundsService } from "../../../src/modules/refunds/service.js";

const mocks = vi.hoisted(() => ({
  findActiveUserSessionById: vi.fn(),
  findActiveApiKeyByHash: vi.fn(),
  findUserById: vi.fn(),
  findMerchantForUser: vi.fn(),
  findRefundById: vi.fn(),
  findPaymentById: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const refundId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000004";
const walletId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000005";
const apiKeyId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000006";
const at = new Date("2026-11-14T00:00:00.000Z");
const user = { id: userId, disabled_at: null, email_verified_at: at };
const apiKey = {
  id: apiKeyId,
  merchant_id: merchantId,
  mode: "test",
  permissions: ["refunds:read"],
};
const sessionContext = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId, mode: "test", role: "owner" },
} as AuthContext;
const apiKeyContext = {
  principal: { kind: "api_key", apiKey, keyHash: "a".repeat(64) },
  merchant: { merchantId, mode: "test" },
} as AuthContext;
const storedRefund = {
  id: refundId,
  merchant_id: merchantId,
  payment_id: walletId,
  mode: "test",
  status: "requested",
  amount_minor: 9_007_199_254_740_993n,
  currency: "MAD",
  created_at: at,
  updated_at: at,
  provider_refund_reference: "private-provider-data",
  failure_code: "private-diagnostic",
};
const db = {} as DatabaseClient;
const service = createRefundStreamReadService({ db, toDto: createRefundDtoMapper(db) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findActiveUserSessionById.mockResolvedValue({ id: sessionId });
  mocks.findActiveApiKeyByHash.mockResolvedValue(apiKey);
  mocks.findUserById.mockResolvedValue(user);
  mocks.findMerchantForUser.mockResolvedValue({ membership_role: "owner" });
  mocks.findRefundById.mockResolvedValue(storedRefund);
  mocks.findPaymentById.mockResolvedValue({ currency: "MAD" });
});

describe("refund stream reads", () => {
  it("projects historical rows through the scoped owning payment without adopting routing metadata", async () => {
    mocks.findRefundById.mockResolvedValue({
      ...storedRefund,
      merchant_id: null,
      mode: null,
      currency: null,
    });
    const snapshot = await service.getSnapshot(
      sessionContext,
      refundId,
      new AbortController().signal,
    );
    expect(snapshot.refund).toMatchObject({
      merchantId,
      mode: "test",
      currency: "MAD",
      amountMinor: "9007199254740993",
    });
    expect(mocks.findPaymentById).toHaveBeenCalledWith(expect.anything(), {
      merchant_id: merchantId,
      mode: "test",
      payment_id: walletId,
    });
    expect(snapshot.refund).not.toHaveProperty("provider_refund_reference");
  });

  it("does not expose a historical refund when its scoped payment is unavailable", async () => {
    mocks.findRefundById.mockResolvedValue({
      ...storedRefund,
      merchant_id: null,
      mode: null,
      currency: null,
    });
    mocks.findPaymentById.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
  });
  it.each(["module", "bootstrap"])(
    "%s forwards notifications and reauthorizes before exposing the new outcome",
    async (layer) => {
      const hub = new ResourceChangeHub();
      const subscribe = vi.spyOn(hub, "subscribe");
      const enqueueProcessing = vi.fn();
      const options = {
        db: {} as DatabaseClient,
        changes: hub,
        enqueuePublication: vi.fn(),
      };
      const send = vi.fn();
      const composed =
        layer === "bootstrap"
          ? createConfiguredRefundsService({ ...options, queue: { send } })
          : createRefundsService({ ...options, enqueueProcessing });
      const controller = new AbortController();
      const events = await composed.stream(sessionContext, refundId, controller.signal);
      const iterator = events[Symbol.asyncIterator]();
      try {
        expect((await iterator.next()).value).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { id: refundId, status: "requested" } },
        });
        const target = {
          resource: "refund" as const,
          merchantId,
          mode: "test" as const,
          resourceId: refundId,
        };
        expect(subscribe).toHaveBeenCalledExactlyOnceWith(target);
        expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
        mocks.findRefundById.mockResolvedValue({
          ...storedRefund,
          status: "succeeded",
          succeeded_at: at,
        });
        const next = iterator.next();
        hub.notify(target);
        const completed = await next;
        expect(completed.value).toMatchObject({
          type: "refund.snapshot",
          data: { refund: { status: "succeeded", amountMinor: "9007199254740993" } },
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

  it("composes the fresh reader into the public refund service without enqueueing work", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createRefundsService({
      db: {} as DatabaseClient,
      enqueueProcessing,
      enqueuePublication: vi.fn(),
    });
    const controller = new AbortController();
    const events = await composed.stream(sessionContext, refundId, controller.signal);
    const iterator = events[Symbol.asyncIterator]();
    try {
      expect((await iterator.next()).value).toMatchObject({
        type: "refund.snapshot",
        data: { refund: { id: refundId, status: "requested", amountMinor: "9007199254740993" } },
      });
      expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
        expect.anything(),
        userId,
        sessionId,
      );
      expect(mocks.findRefundById).toHaveBeenCalledWith(expect.anything(), {
        merchant_id: merchantId,
        mode: "test",
        refund_id: refundId,
      });
      controller.abort();
      expect((await iterator.next()).done).toBe(true);
      expect(mocks.findRefundById).toHaveBeenCalledTimes(1);
      expect(enqueueProcessing).not.toHaveBeenCalled();
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });

  it("rejects a revoked session through the composed stream before returning an iterator", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createRefundsService({
      db: {} as DatabaseClient,
      enqueueProcessing,
      enqueuePublication: vi.fn(),
    });
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(
      composed.stream(sessionContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findRefundById).not.toHaveBeenCalled();
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });

  it("checks the active session and fresh merchant access before returning a public snapshot", async () => {
    const snapshot = await service.getSnapshot(
      sessionContext,
      refundId,
      new AbortController().signal,
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
      expect.anything(),
      userId,
      sessionId,
    );
    expect(mocks.findUserById).toHaveBeenCalledWith(expect.anything(), userId);
    expect(mocks.findMerchantForUser).toHaveBeenCalledWith(expect.anything(), merchantId, userId);
    expect(mocks.findRefundById).toHaveBeenCalledWith(expect.anything(), {
      merchant_id: merchantId,
      mode: "test",
      refund_id: refundId,
    });
    expect(snapshot.refund).toMatchObject({ id: refundId, amountMinor: "9007199254740993" });
    expect(JSON.stringify(snapshot)).not.toContain("private-provider-data");
  });

  it("rejects a revoked or expired session on the next poll before reading refund data", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(sessionContext, refundId, signal);
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(service.getSnapshot(sessionContext, refundId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
    expect(mocks.findRefundById).toHaveBeenCalledTimes(1);
  });

  it("rechecks API-key validity and permission on each poll", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(apiKeyContext, refundId, signal);
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledWith(expect.anything(), {
      key_hash: "a".repeat(64),
      mode: "test",
      required_permission: "refunds:read",
    });
    mocks.findActiveApiKeyByHash.mockResolvedValue(undefined);
    await expect(service.getSnapshot(apiKeyContext, refundId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledTimes(2);
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findRefundById).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...user, disabled_at: at }, "unauthorized"],
    [{ ...user, email_verified_at: null }, "forbidden"],
  ])("rejects user access changes before reading the refund", async (currentUser, code) => {
    mocks.findUserById.mockResolvedValue(currentUser);
    await expect(
      service.getSnapshot(sessionContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", code);
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("rejects removed merchant membership before reading the refund", async () => {
    mocks.findMerchantForUser.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("rejects an API key bound to a different merchant", async () => {
    mocks.findActiveApiKeyByHash.mockResolvedValue({ ...apiKey, merchant_id: walletId });
    await expect(
      service.getSnapshot(apiKeyContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("returns not found for a refund outside the authorized scope", async () => {
    mocks.findRefundById.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("requires authentication before any repository reads", async () => {
    await expect(
      service.getSnapshot(null, refundId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("does not read after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      service.getSnapshot(sessionContext, refundId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("stops before authorization when cancelled during the session lookup", async () => {
    const controller = new AbortController();
    mocks.findActiveUserSessionById.mockImplementationOnce(async () => {
      controller.abort();
      return { id: sessionId };
    });
    await expect(
      service.getSnapshot(sessionContext, refundId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findUserById).not.toHaveBeenCalled();
    expect(mocks.findRefundById).not.toHaveBeenCalled();
  });

  it("withholds refund data when cancelled during the lookup", async () => {
    const controller = new AbortController();
    mocks.findRefundById.mockImplementationOnce(async () => {
      controller.abort();
      return storedRefund;
    });
    await expect(
      service.getSnapshot(sessionContext, refundId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findRefundById).toHaveBeenCalledTimes(1);
  });
});
