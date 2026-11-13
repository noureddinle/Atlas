// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NetworkError } from "../../src/api/errors.js";
import { productKeys, useCreateProduct } from "../../src/hooks/products/index.js";
import type { MerchantModeTarget } from "../../src/lib/scope.js";
import { ids, page, product, tokens } from "../support/fixtures.js";
import { createFakeFetch, Deferred, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const merchantA: MerchantModeTarget = { merchantId: ids.merchantA, mode: "test" };
const merchantB: MerchantModeTarget = { merchantId: ids.merchantB, mode: "test" };
const scopeA = { sessionId: ids.sessionOne, ...merchantA };
const scopeB = { sessionId: ids.sessionOne, ...merchantB };

describe("captured target scope", () => {
  it("updates the scope that was selected at submission, not the current one", async () => {
    const response = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch(() => response.promise);
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { queryClient } = runtime;
    queryClient.setQueryData(productKeys.list(scopeA, {}), page([]));
    queryClient.setQueryData(productKeys.list(scopeB, {}), page([]));

    const { result, rerender } = renderHook(({ target }) => useCreateProduct(target), {
      wrapper: wrapperFor(runtime),
      initialProps: { target: merchantA },
    });
    act(() => result.current.mutate({ name: "Tea" }));
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ target: merchantB });
    response.resolve(json(201, { product: product(ids.productA, ids.merchantA) }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(requests[0]?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/products`);
    expect(queryClient.getQueryData(productKeys.detail(scopeA, ids.productA))).toEqual({
      product: product(ids.productA, ids.merchantA),
    });
    expect(queryClient.getQueryData(productKeys.detail(scopeB, ids.productA))).toBeUndefined();
    expect(queryClient.getQueryState(productKeys.list(scopeA, {}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(productKeys.list(scopeB, {}))?.isInvalidated).toBe(false);
  });

  it("skips cache writes when the submitting session ended before completion", async () => {
    const response = new Deferred<Response>();
    const { fetch } = createFakeFetch(() => response.promise, { ignoreAbort: true });
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { result } = renderHook(() => useCreateProduct(merchantA), {
      wrapper: wrapperFor(runtime),
    });

    act(() => result.current.mutate({ name: "Tea" }));
    act(() => signIn(runtime, ids.sessionTwo, tokens.two));
    response.resolve(json(201, { product: product(ids.productA, ids.merchantA) }));
    await act(() => response.promise.then(() => undefined));

    expect(runtime.queryClient.getQueryData(productKeys.detail(scopeA, ids.productA))).toBe(
      undefined,
    );
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
    // The old session's result is not left on screen for the new session.
    await waitFor(() => expect(result.current.isIdle).toBe(true));
  });
});

describe("idempotency keys", () => {
  it("creates one key per submission and reuses it, with the same input, on resubmit", async () => {
    const outcomes = [
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => Promise.resolve(json(201, { product: product(ids.productA, ids.merchantA) })),
      () => Promise.resolve(json(201, { product: product(ids.productB, ids.merchantA) })),
    ];
    const { fetch, requests } = createFakeFetch(() => {
      const next = outcomes.shift();
      if (!next) throw new Error("Unexpected request");
      return next();
    });
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { result } = renderHook(() => useCreateProduct(merchantA), {
      wrapper: wrapperFor(runtime),
    });

    act(() => result.current.mutate({ name: "Tea" }));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(NetworkError));
    // Mutations are never retried implicitly.
    expect(requests).toHaveLength(1);

    act(() => result.current.resubmit());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    act(() => result.current.mutate({ name: "Coffee" }));
    await waitFor(() => expect(requests).toHaveLength(3));

    const [failed, retried, fresh] = requests.map((request) => ({
      key: request.headers.get("idempotency-key"),
      body: request.body,
    }));
    expect(failed?.key).toMatch(/^[0-9a-f]{32}$/);
    expect(retried).toEqual(failed);
    expect(fresh?.key).not.toBe(failed?.key);
    expect(fresh?.body).toEqual({ name: "Coffee" });
  });
});
