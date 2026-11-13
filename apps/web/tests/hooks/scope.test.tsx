// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useProduct, useProducts } from "../../src/hooks/products/index.js";
import type { MerchantModeTarget } from "../../src/lib/scope.js";
import { ids, page, product, tokens } from "../support/fixtures.js";
import { createFakeFetch, Deferred, json, type RecordedRequest } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const merchantA: MerchantModeTarget = { merchantId: ids.merchantA, mode: "test" };
const merchantB: MerchantModeTarget = { merchantId: ids.merchantB, mode: "test" };
const merchantALive: MerchantModeTarget = { merchantId: ids.merchantA, mode: "live" };

function merchantOf(request: RecordedRequest) {
  const [, , , merchantId, mode] = request.url.pathname.split("/");
  return { merchantId: merchantId ?? "", mode: mode === "live" ? "live" : "test" } as const;
}

describe("merchant scope isolation", () => {
  it("keys every product query by session, merchant and mode", async () => {
    const { fetch } = createFakeFetch((request) => {
      const { merchantId, mode } = merchantOf(request);
      return json(200, page([product(ids.productA, merchantId, mode)]));
    });
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);

    const { result } = renderHook(() => useProducts(merchantA, { active: "true" }), {
      wrapper: wrapperFor(runtime),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = runtime.queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys).toEqual([
      [
        "session",
        ids.sessionOne,
        "merchant",
        ids.merchantA,
        "test",
        "products",
        "list",
        { active: "true" },
      ],
    ]);
    expect(JSON.stringify(keys)).not.toContain(tokens.one);
  });

  it.each([
    ["merchant", merchantB],
    ["mode", merchantALive],
  ])("shows no placeholder data after switching %s", async (_label, next) => {
    const pending = new Deferred<Response>();
    const { fetch } = createFakeFetch((request) => {
      const { merchantId, mode } = merchantOf(request);
      if (merchantId === next.merchantId && mode === next.mode) return pending.promise;
      return json(200, page([product(ids.productA, merchantId, mode)]));
    });
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);

    const { result, rerender } = renderHook(({ target }) => useProducts(target), {
      wrapper: wrapperFor(runtime),
      initialProps: { target: merchantA },
    });
    await waitFor(() => expect(result.current.data?.items[0]?.merchantId).toBe(ids.merchantA));

    rerender({ target: next });
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);

    pending.resolve(json(200, page([product(ids.productB, next.merchantId, next.mode)])));
    await waitFor(() => expect(result.current.data?.items[0]?.id).toBe(ids.productB));
  });

  it("keeps the previous page as placeholder for filter changes within one scope", async () => {
    const pending = new Deferred<Response>();
    const { fetch } = createFakeFetch((request) =>
      request.url.searchParams.get("active") === "false"
        ? pending.promise
        : json(200, page([product(ids.productA, ids.merchantA)])),
    );
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);

    const initialProps: { active: "true" | "false" } = { active: "true" };
    const { result, rerender } = renderHook(({ active }) => useProducts(merchantA, { active }), {
      wrapper: wrapperFor(runtime),
      initialProps,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ active: "false" });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data?.items[0]?.id).toBe(ids.productA);
    pending.resolve(json(200, page([])));
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
  });

  it("stays disabled without a session, a merchant or an identifier", async () => {
    const { fetch, requests } = createFakeFetch(() => json(200, page([])));
    const runtime = createTestRuntime(fetch);

    const signedOut = renderHook(() => useProducts(merchantA), { wrapper: wrapperFor(runtime) });
    signIn(runtime, ids.sessionOne, tokens.one);
    const noMerchant = renderHook(() => useProducts(null), { wrapper: wrapperFor(runtime) });
    const noId = renderHook(() => useProduct(merchantA, undefined), {
      wrapper: wrapperFor(runtime),
    });

    await waitFor(() => expect(signedOut.result.current.isSuccess).toBe(true));
    expect(noMerchant.result.current.fetchStatus).toBe("idle");
    expect(noId.result.current.fetchStatus).toBe("idle");
    expect(noId.result.current.data).toBeUndefined();
    // Only the signed-out hook fetched, and only after a session existed.
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
  });
});
