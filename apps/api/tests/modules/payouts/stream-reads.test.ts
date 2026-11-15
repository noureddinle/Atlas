import type { DatabaseClient } from "@software/db";
import { ResourceChangeHub } from "@software/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredPayoutsService } from "../../../src/bootstrap/payouts.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { createPayoutStreamReadService } from "../../../src/modules/payouts/reads.js";
import { createPayoutsService } from "../../../src/modules/payouts/service.js";

const mocks = vi.hoisted(() => ({
  findActiveUserSessionById: vi.fn(),
  findActiveApiKeyByHash: vi.fn(),
  findUserById: vi.fn(),
  findMerchantForUser: vi.fn(),
  findPayoutById: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  ...mocks,
}));

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const payoutId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000004";
const walletId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000005";
const apiKeyId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000006";
const at = new Date("2026-11-14T00:00:00.000Z");
const user = { id: userId, disabled_at: null, email_verified_at: at };
const apiKey = {
  id: apiKeyId,
  merchant_id: merchantId,
  mode: "test",
  permissions: ["payouts:read"],
};
const sessionContext = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId, mode: "test", role: "owner" },
} as AuthContext;
const apiKeyContext = {
  principal: { kind: "api_key", apiKey, keyHash: "a".repeat(64) },
  merchant: { merchantId, mode: "test" },
} as AuthContext;
const storedPayout = {
  id: payoutId,
  merchant_id: merchantId,
  wallet_id: walletId,
  account_id: walletId,
  mode: "test",
  status: "requested",
  amount_minor: 9_007_199_254_740_993n,
  fee_minor: 0n,
  currency: "MAD",
  requested_at: at,
  paid_at: null,
  updated_at: at,
  provider_transfer_reference: "private-provider-data",
  rib_encrypted: "private-bank-data",
};
const service = createPayoutStreamReadService({ db: {} as DatabaseClient });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findActiveUserSessionById.mockResolvedValue({ id: sessionId });
  mocks.findActiveApiKeyByHash.mockResolvedValue(apiKey);
  mocks.findUserById.mockResolvedValue(user);
  mocks.findMerchantForUser.mockResolvedValue({ membership_role: "owner" });
  mocks.findPayoutById.mockResolvedValue(storedPayout);
});

describe("payout stream reads", () => {
  it.each(["module", "bootstrap"])(
    "%s forwards notifications and reauthorizes before exposing the new outcome",
    async (layer) => {
      const hub = new ResourceChangeHub();
      const subscribe = vi.spyOn(hub, "subscribe");
      const enqueueProcessing = vi.fn();
      const options = {
        db: {} as DatabaseClient,
        changes: hub,
        quoteFee: vi.fn(),
        enqueuePublication: vi.fn(),
      };
      const send = vi.fn();
      const composed =
        layer === "bootstrap"
          ? createConfiguredPayoutsService({ ...options, queue: { send } })
          : createPayoutsService({ ...options, enqueueProcessing });
      const controller = new AbortController();
      const events = await composed.stream(sessionContext, payoutId, controller.signal);
      const iterator = events[Symbol.asyncIterator]();
      try {
        expect((await iterator.next()).value).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { id: payoutId, status: "requested" } },
        });
        const target = {
          resource: "payout" as const,
          merchantId,
          mode: "test" as const,
          resourceId: payoutId,
        };
        expect(subscribe).toHaveBeenCalledExactlyOnceWith(target);
        expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
        mocks.findPayoutById.mockResolvedValue({
          ...storedPayout,
          status: "paid",
          paid_at: at,
        });
        const next = iterator.next();
        hub.notify(target);
        const completed = await next;
        expect(completed.value).toMatchObject({
          type: "payout.snapshot",
          data: { payout: { status: "paid", amountMinor: "9007199254740993" } },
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

  it("composes the fresh reader into the public payout service without enqueueing work", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createPayoutsService({
      db: {} as DatabaseClient,
      enqueueProcessing,
      enqueuePublication: vi.fn(),
      quoteFee: vi.fn(),
    });
    const controller = new AbortController();
    const events = await composed.stream(sessionContext, payoutId, controller.signal);
    const iterator = events[Symbol.asyncIterator]();
    try {
      expect((await iterator.next()).value).toMatchObject({
        type: "payout.snapshot",
        data: { payout: { id: payoutId, status: "requested", amountMinor: "9007199254740993" } },
      });
      expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
        expect.anything(),
        userId,
        sessionId,
      );
      expect(mocks.findPayoutById).toHaveBeenCalledWith(expect.anything(), {
        merchant_id: merchantId,
        mode: "test",
        payout_id: payoutId,
      });
      controller.abort();
      expect((await iterator.next()).done).toBe(true);
      expect(mocks.findPayoutById).toHaveBeenCalledTimes(1);
      expect(enqueueProcessing).not.toHaveBeenCalled();
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });

  it("rejects a revoked session through the composed stream before returning an iterator", async () => {
    const enqueueProcessing = vi.fn();
    const composed = createPayoutsService({
      db: {} as DatabaseClient,
      enqueueProcessing,
      enqueuePublication: vi.fn(),
      quoteFee: vi.fn(),
    });
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(
      composed.stream(sessionContext, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
    expect(enqueueProcessing).not.toHaveBeenCalled();
  });

  it("checks the active session and fresh merchant access before returning a public snapshot", async () => {
    const snapshot = await service.getSnapshot(
      sessionContext,
      payoutId,
      new AbortController().signal,
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledWith(
      expect.anything(),
      userId,
      sessionId,
    );
    expect(mocks.findUserById).toHaveBeenCalledWith(expect.anything(), userId);
    expect(mocks.findMerchantForUser).toHaveBeenCalledWith(expect.anything(), merchantId, userId);
    expect(mocks.findPayoutById).toHaveBeenCalledWith(expect.anything(), {
      merchant_id: merchantId,
      mode: "test",
      payout_id: payoutId,
    });
    expect(snapshot.payout).toMatchObject({ id: payoutId, amountMinor: "9007199254740993" });
    expect(JSON.stringify(snapshot)).not.toContain("private-provider-data");
  });

  it("rejects a revoked or expired session on the next poll before reading payout data", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(sessionContext, payoutId, signal);
    mocks.findActiveUserSessionById.mockResolvedValue(undefined);
    await expect(service.getSnapshot(sessionContext, payoutId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveUserSessionById).toHaveBeenCalledTimes(2);
    expect(mocks.findPayoutById).toHaveBeenCalledTimes(1);
  });

  it("rechecks API-key validity and permission on each poll", async () => {
    const signal = new AbortController().signal;
    await service.getSnapshot(apiKeyContext, payoutId, signal);
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledWith(expect.anything(), {
      key_hash: "a".repeat(64),
      mode: "test",
      required_permission: "payouts:read",
    });
    mocks.findActiveApiKeyByHash.mockResolvedValue(undefined);
    await expect(service.getSnapshot(apiKeyContext, payoutId, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.findActiveApiKeyByHash).toHaveBeenCalledTimes(2);
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findPayoutById).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...user, disabled_at: at }, "unauthorized"],
    [{ ...user, email_verified_at: null }, "forbidden"],
  ])("rejects user access changes before reading the payout", async (currentUser, code) => {
    mocks.findUserById.mockResolvedValue(currentUser);
    await expect(
      service.getSnapshot(sessionContext, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", code);
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("rejects removed merchant membership before reading the payout", async () => {
    mocks.findMerchantForUser.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("rejects an API key bound to a different merchant", async () => {
    mocks.findActiveApiKeyByHash.mockResolvedValue({ ...apiKey, merchant_id: walletId });
    await expect(
      service.getSnapshot(apiKeyContext, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("returns not found for a payout outside the authorized scope", async () => {
    mocks.findPayoutById.mockResolvedValue(undefined);
    await expect(
      service.getSnapshot(sessionContext, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("requires authentication before any repository reads", async () => {
    await expect(
      service.getSnapshot(null, payoutId, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findActiveApiKeyByHash).not.toHaveBeenCalled();
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("does not read after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      service.getSnapshot(sessionContext, payoutId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findActiveUserSessionById).not.toHaveBeenCalled();
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("stops before authorization when cancelled during the session lookup", async () => {
    const controller = new AbortController();
    mocks.findActiveUserSessionById.mockImplementationOnce(async () => {
      controller.abort();
      return { id: sessionId };
    });
    await expect(
      service.getSnapshot(sessionContext, payoutId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findUserById).not.toHaveBeenCalled();
    expect(mocks.findPayoutById).not.toHaveBeenCalled();
  });

  it("withholds payout data when cancelled during the lookup", async () => {
    const controller = new AbortController();
    mocks.findPayoutById.mockImplementationOnce(async () => {
      controller.abort();
      return storedPayout;
    });
    await expect(
      service.getSnapshot(sessionContext, payoutId, controller.signal),
    ).rejects.toThrow();
    expect(mocks.findPayoutById).toHaveBeenCalledTimes(1);
  });
});
