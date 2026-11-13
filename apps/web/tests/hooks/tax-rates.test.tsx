// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError, NetworkError, ResponseValidationError } from "../../src/api/errors.js";
import type { CreateTaxRateInput } from "../../src/api/tax-rates.js";
import {
  taxRateKeys,
  useCreateTaxRate,
  useInfiniteTaxRates,
  useTaxRate,
  useTaxRates,
  useUpdateTaxRate,
} from "../../src/hooks/tax-rates/index.js";
import type { MerchantModeTarget } from "../../src/lib/scope.js";
import { ids, page, taxRate, tokens } from "../support/fixtures.js";
import { apiError, createFakeFetch, Deferred, type FakeHandler, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const target: MerchantModeTarget = { merchantId: ids.merchantA, mode: "test" };
const other: MerchantModeTarget = { merchantId: ids.merchantB, mode: "test" };
const live: MerchantModeTarget = { ...target, mode: "live" };
const scope = { sessionId: ids.sessionOne, ...target };
const rate = taxRate(ids.taxRateA, ids.merchantA);
const input: CreateTaxRateInput = {
  displayName: "TVA",
  percentage: "20.00",
  inclusive: false,
  country: "MA",
  description: null,
};
const runtimes: ReturnType<typeof createTestRuntime>[] = [];

function setup(handler: FakeHandler, options: { ignoreAbort?: boolean } = {}) {
  const { fetch, requests } = createFakeFetch(handler, options);
  const runtime = createTestRuntime(fetch);
  runtimes.push(runtime);
  signIn(runtime, ids.sessionOne, tokens.one);
  return { runtime, requests };
}

afterEach(() => {
  cleanup();
  for (const runtime of runtimes.splice(0)) runtime.queryClient.clear();
});

describe("tax-rate queries", () => {
  it("waits for a session and leaves missing targets/identifiers disabled", async () => {
    const { runtime, requests } = setup(() => json(200, page([rate])));
    runtime.sessions.end(ids.sessionOne, "logout");
    const { result } = renderHook(
      () => ({
        list: useTaxRates(target),
        missingTarget: useInfiniteTaxRates(null),
        missingId: useTaxRate(target, null),
      }),
      { wrapper: wrapperFor(runtime) },
    );
    expect(result.current.list.fetchStatus).toBe("idle");
    expect(requests).toHaveLength(0);
    act(() => signIn(runtime, ids.sessionOne, tokens.one));
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    expect(result.current.missingTarget.fetchStatus).toBe("idle");
    expect(result.current.missingId.fetchStatus).toBe("idle");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
  });

  it.each([
    ["merchant", other],
    ["mode", live],
  ] as const)("does not carry list placeholders across a %s change", async (_label, next) => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup((request) =>
      request.url.pathname.includes(`/${next.merchantId}/${next.mode}/`)
        ? pending.promise
        : json(200, page([rate])),
    );
    const { result, rerender } = renderHook(
      ({ selected }) => useTaxRates(selected, { active: "true" }),
      {
        wrapper: wrapperFor(runtime),
        initialProps: { selected: target },
      },
    );
    await waitFor(() => expect(result.current.data?.items).toEqual([rate]));
    rerender({ selected: next });
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);
    const nextRate = taxRate(ids.taxRateB, next.merchantId, next.mode);
    pending.resolve(json(200, page([nextRate])));
    await waitFor(() => expect(result.current.data?.items).toEqual([nextRate]));
    expect(runtime.queryClient.getQueryData(taxRateKeys.list(scope, { active: "true" }))).toEqual(
      page([rate]),
    );
    const keys = runtime.queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys).toHaveLength(2);
    expect(JSON.stringify(keys)).not.toContain(tokens.one);
    expect(requests[1]?.url.pathname).toBe(
      `/v1/merchants/${next.merchantId}/${next.mode}/tax-rates`,
    );
  });

  it("keeps a scoped placeholder while changing the active filter", async () => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup((request) =>
      request.url.searchParams.get("active") === "false"
        ? pending.promise
        : json(200, page([rate])),
    );
    const initialProps: { active: "true" | "false" } = { active: "true" };
    const { result, rerender } = renderHook(({ active }) => useTaxRates(target, { active }), {
      wrapper: wrapperFor(runtime),
      initialProps,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ active: "false" });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data?.items).toEqual([rate]);
    const archived = { ...rate, active: false };
    pending.resolve(json(200, page([archived])));
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.items).toEqual([archived]);
    expect(requests[1]?.url.searchParams.get("active")).toBe("false");
  });

  it("loads detail with its exact decimal percentage string", async () => {
    const { runtime, requests } = setup(() => json(200, { taxRate: rate }));
    const { result } = renderHook(() => useTaxRate(target, rate.id), {
      wrapper: wrapperFor(runtime),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ taxRate: rate });
    expect(result.current.data?.taxRate.percentage).toBe("20.00");
    expect(requests[0]?.url.pathname).toBe(
      `/v1/merchants/${ids.merchantA}/test/tax-rates/${rate.id}`,
    );
  });

  it("follows UUID cursors, retains filters and keeps infinite data separate from ordinary lists", async () => {
    const nextRate = taxRate(ids.taxRateB, ids.merchantA);
    const { runtime, requests } = setup((request) =>
      request.url.searchParams.get("cursor") === nextRate.id
        ? json(200, page([nextRate]))
        : json(200, page([rate], nextRate.id)),
    );
    const { result } = renderHook(
      () => useInfiniteTaxRates(target, { active: "true", limit: "1" }),
      { wrapper: wrapperFor(runtime) },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage().then(() => undefined));
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.data?.pageParams).toEqual([null, nextRate.id]);
    expect(requests.map((request) => Object.fromEntries(request.url.searchParams))).toEqual([
      { active: "true", limit: "1" },
      { active: "true", limit: "1", cursor: nextRate.id },
    ]);
    expect(
      runtime.queryClient.getQueryData(taxRateKeys.list(scope, { active: "true", limit: "1" })),
    ).toBeUndefined();
  });

  it("aborts the previous scope's read and rejects its late response", async () => {
    const pending = new Deferred<Response>();
    const liveRate = taxRate(ids.taxRateB, ids.merchantA, "live");
    const { runtime, requests } = setup(
      (request) =>
        request.url.pathname.includes("/test/") ? pending.promise : json(200, page([liveRate])),
      { ignoreAbort: true },
    );
    const { result, rerender } = renderHook(({ selected }) => useTaxRates(selected), {
      wrapper: wrapperFor(runtime),
      initialProps: { selected: target },
    });
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ selected: live });
    await waitFor(() => expect(result.current.data?.items).toEqual([liveRate]));
    expect(requests[0]?.init.signal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve(json(200, page([rate])));
      await pending.promise;
    });
    expect(runtime.queryClient.getQueryData(taxRateKeys.list(scope, {}))).toBeUndefined();
    expect(result.current.data?.items).toEqual([liveRate]);
  });

  it.each([20, "20.001"])(
    "rejects invalid percentage response %s without retrying",
    async (percentage) => {
      const { runtime, requests } = setup(() => json(200, { taxRate: { ...rate, percentage } }));
      const { result } = renderHook(() => useTaxRate(target, rate.id), {
        wrapper: wrapperFor(runtime),
      });
      await waitFor(() => expect(result.current.error).toBeInstanceOf(ResponseValidationError));
      expect(result.current.data).toBeUndefined();
      expect(requests).toHaveLength(1);
    },
  );
});

describe("tax-rate mutations", () => {
  it.each([
    ["merchant", other],
    ["mode", live],
  ] as const)("creates using the submitted scope even after switching %s", async (_label, next) => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup(() => pending.promise);
    const nextScope = { sessionId: ids.sessionOne, ...next };
    for (const selected of [scope, nextScope]) {
      for (const active of ["true", "false"] as const)
        runtime.queryClient.setQueryData(taxRateKeys.list(selected, { active }), page([]));
      runtime.queryClient.setQueryData(taxRateKeys.infinite(selected, {}), {
        pages: [page([])],
        pageParams: [null],
      });
    }
    const { result, rerender } = renderHook(({ selected }) => useCreateTaxRate(selected), {
      wrapper: wrapperFor(runtime),
      initialProps: { selected: target },
    });
    act(() => result.current.mutate(input));
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender({ selected: next });
    pending.resolve(json(201, { taxRate: rate }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[0]?.body).toEqual(input);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("idempotency-key")).toMatch(/^[0-9a-f]{32}$/);
    expect(requests[0]?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/tax-rates`);
    expect(runtime.queryClient.getQueryData(taxRateKeys.detail(scope, rate.id))).toEqual({
      taxRate: rate,
    });
    expect(
      runtime.queryClient.getQueryData(taxRateKeys.detail(nextScope, rate.id)),
    ).toBeUndefined();
    for (const active of ["true", "false"] as const) {
      expect(
        runtime.queryClient.getQueryState(taxRateKeys.list(scope, { active }))?.isInvalidated,
      ).toBe(true);
      expect(
        runtime.queryClient.getQueryState(taxRateKeys.list(nextScope, { active }))?.isInvalidated,
      ).toBe(false);
    }
    expect(runtime.queryClient.getQueryState(taxRateKeys.infinite(scope, {}))?.isInvalidated).toBe(
      true,
    );
    expect(
      runtime.queryClient.getQueryState(taxRateKeys.infinite(nextScope, {}))?.isInvalidated,
    ).toBe(false);
  });

  it("archives via PATCH, preserves explicit null and refreshes the active list", async () => {
    let archived = false;
    const { runtime, requests } = setup((request) => {
      if (request.method === "PATCH") {
        archived = true;
        return json(200, { taxRate: { ...rate, active: false } });
      }
      return json(200, page(archived ? [] : [rate]));
    });
    const { result } = renderHook(
      () => ({ list: useTaxRates(target, { active: "true" }), update: useUpdateTaxRate(target) }),
      { wrapper: wrapperFor(runtime) },
    );
    await waitFor(() => expect(result.current.list.data?.items).toEqual([rate]));
    act(() =>
      result.current.update.mutate({
        taxRateId: rate.id,
        body: { active: false, description: null },
      }),
    );
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.list.data?.items).toEqual([]));
    const write = requests.find((request) => request.method === "PATCH");
    expect(write?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/tax-rates/${rate.id}`);
    expect(write?.body).toEqual({ active: false, description: null });
    expect(runtime.queryClient.getQueryData(taxRateKeys.detail(scope, rate.id))).toEqual({
      taxRate: { ...rate, active: false },
    });
  });

  it("reuses the exact failed submission on retry, even after changing mode", async () => {
    let attempt = 0;
    const { runtime, requests } = setup((request) =>
      ++attempt === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : json(201, {
            taxRate: { ...rate, mode: request.url.pathname.includes("/live/") ? "live" : "test" },
          }),
    );
    const { result, rerender } = renderHook(({ selected }) => useCreateTaxRate(selected), {
      wrapper: wrapperFor(runtime),
      initialProps: { selected: target },
    });
    act(() => result.current.mutate(input));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(NetworkError));
    expect(requests).toHaveLength(1);
    rerender({ selected: live });
    act(() => result.current.resubmit());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[1]?.url.href).toBe(requests[0]?.url.href);
    expect(requests[1]?.body).toEqual(input);
    expect(requests[1]?.headers.get("idempotency-key")).toBe(
      requests[0]?.headers.get("idempotency-key"),
    );
    act(() => result.current.mutate(input));
    await waitFor(() => expect(requests).toHaveLength(3));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[2]?.url.pathname).toContain("/live/");
    expect(requests[2]?.headers.get("idempotency-key")).not.toBe(
      requests[0]?.headers.get("idempotency-key"),
    );
  });

  it("keeps cached rates unchanged when the server rejects a write", async () => {
    const { runtime, requests } = setup(() => apiError(409, "conflict"));
    runtime.queryClient.setQueryData(taxRateKeys.detail(scope, rate.id), { taxRate: rate });
    const { result } = renderHook(() => useUpdateTaxRate(target), { wrapper: wrapperFor(runtime) });
    act(() => result.current.mutate({ taxRateId: rate.id, body: { active: false } }));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
    expect(runtime.queryClient.getQueryData(taxRateKeys.detail(scope, rate.id))).toEqual({
      taxRate: rate,
    });
    expect(requests).toHaveLength(1);
  });

  it("does not let an older detail read restore an archived rate", async () => {
    const pending = new Deferred<Response>();
    const archived = { ...rate, active: false };
    const { runtime, requests } = setup(
      (request) =>
        request.method === "PATCH" ? json(200, { taxRate: archived }) : pending.promise,
      { ignoreAbort: true },
    );
    const { result } = renderHook(
      () => ({ detail: useTaxRate(target, rate.id), update: useUpdateTaxRate(target) }),
      { wrapper: wrapperFor(runtime) },
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => result.current.update.mutate({ taxRateId: rate.id, body: { active: false } }));
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
    expect(runtime.queryClient.getQueryData(taxRateKeys.detail(scope, rate.id))).toEqual({
      taxRate: archived,
    });
    expect(requests[0]?.init.signal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve(json(200, { taxRate: rate }));
      await pending.promise;
    });
    await waitFor(() => expect(result.current.detail.fetchStatus).toBe("idle"));
    expect(result.current.detail.data).toEqual({ taxRate: archived });
  });

  it("does not restore an ended session's cache after a pending archive completes", async () => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup(() => pending.promise, { ignoreAbort: true });
    const { result } = renderHook(() => useUpdateTaxRate(target), { wrapper: wrapperFor(runtime) });
    act(() => result.current.mutate({ taxRateId: rate.id, body: { active: false } }));
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => signIn(runtime, ids.sessionTwo, tokens.two));
    await act(async () => {
      pending.resolve(json(200, { taxRate: { ...rate, active: false } }));
      await pending.promise;
    });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
  });
});
