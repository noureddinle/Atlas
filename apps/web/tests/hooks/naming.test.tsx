// @vitest-environment happy-dom
import type { WalletBalanceResponse } from "@software/contract";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { accountKeys, useSetDefaultAccount } from "../../src/hooks/accounts/index.js";
import { checkoutOriginKeys, useUpdateCheckoutOrigin } from "../../src/hooks/checkout/index.js";
import { payoutKeys, useRequestPayout } from "../../src/hooks/payouts/index.js";
import { walletKeys } from "../../src/hooks/wallets/index.js";
import type { MerchantModeTarget } from "../../src/lib/scope.js";
import { ids, page, tokens } from "../support/fixtures.js";
import { createFakeFetch, Deferred, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const accountId = "d1c2d3e4-0005-4000-8000-000000000005";
const originId = "e1c2d3e4-0006-4000-8000-000000000006";
const walletId = "f1c2d3e4-0007-4000-8000-000000000007";
const payoutId = "a1c2d3e4-0008-4000-8000-000000000008";
const at = "2026-11-13T10:00:00.000Z";
const testTarget: MerchantModeTarget = { merchantId: ids.merchantA, mode: "test" };
const liveTarget: MerchantModeTarget = { ...testTarget, mode: "live" };
const testScope = { sessionId: ids.sessionOne, ...testTarget };
const liveScope = { sessionId: ids.sessionOne, ...liveTarget };
const account = {
  id: accountId,
  merchantId: ids.merchantA,
  holderName: "Synthetic Merchant",
  bankName: null,
  ribLast4: "1234",
  isDefault: true,
  disabledAt: null,
  createdAt: at,
  updatedAt: at,
};

describe("renamed frontend resources", () => {
  it("uses the account response and invalidates default details only for the submitted merchant", async () => {
    const response = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch(() => response.promise);
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const scopeA = { sessionId: ids.sessionOne, merchantId: ids.merchantA };
    const scopeB = { sessionId: ids.sessionOne, merchantId: ids.merchantB };
    const previousId = ids.productA;
    const { queryClient } = runtime;
    queryClient.setQueryData(accountKeys.list(scopeA, {}), page([]));
    queryClient.setQueryData(accountKeys.list(scopeB, {}), page([]));
    queryClient.setQueryData(accountKeys.detail(scopeA, previousId), {
      account: { ...account, id: previousId },
    });
    const { result, rerender } = renderHook(({ merchantId }) => useSetDefaultAccount(merchantId), {
      wrapper: wrapperFor(runtime),
      initialProps: { merchantId: String(ids.merchantA) },
    });

    act(() => result.current.mutate({ accountId }));
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ merchantId: ids.merchantB });
    response.resolve(json(200, { account }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(requests[0]?.url.pathname).toBe(
      `/v1/merchants/${ids.merchantA}/accounts/${accountId}/default`,
    );
    expect(requests[0]?.body).toEqual({});
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
    expect(requests[0]?.headers.get("idempotency-key")).toMatch(/^[0-9a-f]{32}$/);
    expect(queryClient.getQueryData(accountKeys.detail(scopeA, accountId))).toEqual({ account });
    expect(queryClient.getQueryState(accountKeys.detail(scopeA, previousId))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(accountKeys.list(scopeA, {}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(accountKeys.list(scopeB, {}))?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(accountKeys.detail(scopeB, accountId))).toBeUndefined();
  });

  it("updates an origin through checkout while preserving the mode captured at submission", async () => {
    const response = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch(() => response.promise);
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { queryClient } = runtime;
    queryClient.setQueryData(checkoutOriginKeys.list(testScope, {}), page([]));
    queryClient.setQueryData(checkoutOriginKeys.list(liveScope, {}), page([]));
    const { result, rerender } = renderHook(({ target }) => useUpdateCheckoutOrigin(target), {
      wrapper: wrapperFor(runtime),
      initialProps: { target: testTarget },
    });

    act(() => result.current.mutate({ checkoutOriginId: originId, body: { active: false } }));
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ target: liveTarget });
    const checkoutOrigin = {
      id: originId,
      merchantId: ids.merchantA,
      mode: "test",
      origin: "https://shop.example.test",
      active: false,
      createdAt: at,
      updatedAt: at,
    };
    response.resolve(json(200, { checkoutOrigin }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(requests[0]?.method).toBe("PATCH");
    expect(requests[0]?.url.pathname).toBe(
      `/v1/merchants/${ids.merchantA}/test/checkout-origins/${originId}`,
    );
    expect(requests[0]?.body).toEqual({ active: false });
    expect(queryClient.getQueryData(checkoutOriginKeys.detail(testScope, originId))).toEqual({
      checkoutOrigin,
    });
    expect(
      queryClient.getQueryData(checkoutOriginKeys.detail(liveScope, originId)),
    ).toBeUndefined();
    expect(queryClient.getQueryState(checkoutOriginKeys.list(testScope, {}))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(checkoutOriginKeys.list(liveScope, {}))?.isInvalidated).toBe(
      false,
    );
  });

  it("submits accountId and keeps payout money strings server-authoritative", async () => {
    const response = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch(() => response.promise);
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { queryClient } = runtime;
    const quoteInput = {
      walletId,
      accountId,
      amountMinor: "9007199254740993",
      currency: "MAD" as const,
    };
    const input = { ...quoteInput, expectedFeeMinor: "1" };
    queryClient.setQueryData(payoutKeys.quote(testScope, quoteInput), {
      quote: {
        amountMinor: input.amountMinor,
        feeMinor: "1",
        totalMinor: "9007199254740994",
        currency: "MAD",
      },
    });
    const balanceKey = walletKeys.balance(testScope, walletId);
    const balance: WalletBalanceResponse = {
      wallet: {
        id: walletId,
        merchantId: ids.merchantA,
        mode: "test",
        currency: "MAD",
        status: "active",
        tier: "level_1",
        createdAt: at,
        updatedAt: at,
      },
      balance: { availableMinor: "9007199254740994", pendingMinor: "0", reservedMinor: "0" },
    };
    queryClient.setQueryData(balanceKey, balance);
    const { result } = renderHook(() => useRequestPayout(testTarget), {
      wrapper: wrapperFor(runtime),
    });

    act(() => result.current.mutate(input));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.body).toEqual(input);
    expect(queryClient.getQueryData(payoutKeys.detail(testScope, payoutId))).toBeUndefined();
    expect(queryClient.getQueryData(balanceKey)).toEqual(balance);
    const payout = {
      id: payoutId,
      merchantId: ids.merchantA,
      walletId,
      accountId,
      mode: "test",
      status: "requested",
      amountMinor: input.amountMinor,
      feeMinor: "1",
      currency: "MAD",
      requestedAt: at,
      paidAt: null,
      updatedAt: at,
    };
    response.resolve(json(201, { payout }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData(payoutKeys.detail(testScope, payoutId))).toEqual({ payout });
    expect(queryClient.getQueryState(payoutKeys.quote(testScope, quoteInput))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(balanceKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(balanceKey)).toEqual(balance);
  });
});
