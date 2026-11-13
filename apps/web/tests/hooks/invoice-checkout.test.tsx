// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { checkoutSessionKeys, useCreateCheckoutSession } from "../../src/hooks/checkout/index.js";
import { ids, tokens } from "../support/fixtures.js";
import { createFakeFetch, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

afterEach(cleanup);

it("uses the existing checkout hook for invoice collection and keeps its capability URL out of query data", async () => {
  const target = { merchantId: ids.merchantA, mode: "test" as const };
  const at = "2026-11-13T10:00:00.000Z";
  const checkoutSession = {
    id: ids.job,
    ...target,
    invoiceId: ids.taxRateA,
    customerId: ids.user,
    paymentId: null,
    paymentLinkId: null,
    status: "open",
    amountMinor: "1200",
    currency: "MAD",
    locale: "fr",
    expiresAt: at,
    completedAt: null,
    createdAt: at,
    taxCalculation: "manual",
    defaultTaxRateId: null,
  };
  const url = `https://checkout.example/c/${"s".repeat(43)}`;
  const { fetch, requests } = createFakeFetch(() => json(201, { checkoutSession, url }));
  const runtime = createTestRuntime(fetch);
  signIn(runtime, ids.sessionOne, tokens.one);
  const { result, unmount } = renderHook(() => useCreateCheckoutSession(target), {
    wrapper: wrapperFor(runtime),
  });
  try {
    const input = {
      invoiceId: ids.taxRateA,
      walletId: ids.productA,
      successUrl: "https://shop.example/ok",
      cancelUrl: "https://shop.example/cancel",
    };
    act(() => result.current.mutate(input));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[0]?.body).toEqual(input);
    expect(requests[0]?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/checkout-sessions`);
    expect(requests[0]?.headers.get("idempotency-key")).toMatch(/^[0-9a-f]{32}$/);
    expect(result.current.data?.checkoutSession.invoiceId).toBe(ids.taxRateA);
    const data = runtime.queryClient.getQueryData(
      checkoutSessionKeys.detail({ sessionId: ids.sessionOne, ...target }, checkoutSession.id),
    );
    expect(data).toEqual({ checkoutSession });
    expect(JSON.stringify(data)).not.toContain(url);
  } finally {
    unmount();
    runtime.queryClient.clear();
  }
});
