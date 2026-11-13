// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError, NetworkError } from "../../src/api/errors.js";
import {
  merchantKeys,
  useMerchantTaxSettings,
  useUpdateMerchantTaxSettings,
} from "../../src/hooks/merchants/index.js";
import type { MerchantModeTarget } from "../../src/lib/scope.js";
import { ids, merchantTaxSettings, tokens } from "../support/fixtures.js";
import { apiError, createFakeFetch, Deferred, type FakeHandler, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const target: MerchantModeTarget = { merchantId: ids.merchantA, mode: "test" };
const other: MerchantModeTarget = { merchantId: ids.merchantB, mode: "test" };
const live: MerchantModeTarget = { ...target, mode: "live" };
const scope = { sessionId: ids.sessionOne, ...target };
const original = { taxSettings: merchantTaxSettings(ids.merchantA) };
const cleared = { taxSettings: merchantTaxSettings(ids.merchantA, "test", null) };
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

describe("merchant tax-settings queries", () => {
  it("waits for the session and target and accepts an unconfigured null default", async () => {
    const { runtime, requests } = setup(() => json(200, cleared));
    runtime.sessions.end(ids.sessionOne, "logout");
    const { result } = renderHook(
      () => ({ configured: useMerchantTaxSettings(target), missing: useMerchantTaxSettings(null) }),
      { wrapper: wrapperFor(runtime) },
    );
    expect(requests).toHaveLength(0);
    expect(result.current.configured.fetchStatus).toBe("idle");
    act(() => signIn(runtime, ids.sessionOne, tokens.one));
    await waitFor(() => expect(result.current.configured.isSuccess).toBe(true));
    expect(result.current.configured.data).toEqual(cleared);
    expect(result.current.missing.fetchStatus).toBe("idle");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/tax-settings`);
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
  });

  it.each([
    ["merchant", other],
    ["mode", live],
  ] as const)(
    "keeps separate settings and shows no old default after switching %s",
    async (_label, next) => {
      const pending = new Deferred<Response>();
      const { runtime } = setup((request) =>
        request.url.pathname.includes(`/${next.merchantId}/${next.mode}/`)
          ? pending.promise
          : json(200, original),
      );
      const { result, rerender } = renderHook(({ selected }) => useMerchantTaxSettings(selected), {
        wrapper: wrapperFor(runtime),
        initialProps: { selected: target },
      });
      await waitFor(() => expect(result.current.data).toEqual(original));
      rerender({ selected: next });
      await waitFor(() => expect(result.current.isFetching).toBe(true));
      expect(result.current.data).toBeUndefined();
      expect(result.current.isPlaceholderData).toBe(false);
      const nextSettings = {
        taxSettings: merchantTaxSettings(next.merchantId, next.mode, ids.taxRateB),
      };
      pending.resolve(json(200, nextSettings));
      await waitFor(() => expect(result.current.data).toEqual(nextSettings));
      expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(scope))).toEqual(original);
      expect(
        runtime.queryClient.getQueryData(merchantKeys.taxSettings({ ...scope, ...next })),
      ).toEqual(nextSettings);
      const keys = runtime.queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey);
      expect(keys).toHaveLength(2);
      expect(JSON.stringify(keys)).not.toContain(tokens.one);
    },
  );

  it("aborts a replaced session's read and ignores a response already in flight", async () => {
    const pending = new Deferred<Response>();
    const nextSettings = { taxSettings: merchantTaxSettings(ids.merchantA, "test", ids.taxRateB) };
    const { runtime, requests } = setup(
      (request) =>
        request.headers.get("authorization") === `Bearer ${tokens.one}`
          ? pending.promise
          : json(200, nextSettings),
      { ignoreAbort: true },
    );
    const { result } = renderHook(() => useMerchantTaxSettings(target), {
      wrapper: wrapperFor(runtime),
    });
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => signIn(runtime, ids.sessionTwo, tokens.two));
    await waitFor(() => expect(result.current.data).toEqual(nextSettings));
    expect(requests[0]?.init.signal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve(json(200, original));
      await pending.promise;
    });
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
    expect(result.current.data).toEqual(nextSettings);
  });
});

describe("merchant tax-settings mutations", () => {
  it.each([
    ["merchant", other],
    ["mode", live],
  ] as const)(
    "clears the submitted default after switching %s without changing other scopes",
    async (_label, next) => {
      const pending = new Deferred<Response>();
      const { runtime, requests } = setup(() => pending.promise);
      const nextScope = { ...scope, ...next };
      const nextSettings = {
        taxSettings: merchantTaxSettings(next.merchantId, next.mode, ids.taxRateB),
      };
      runtime.queryClient.setQueryData(merchantKeys.taxSettings(scope), original);
      runtime.queryClient.setQueryData(merchantKeys.taxSettings(nextScope), nextSettings);
      const { result, rerender } = renderHook(
        ({ selected }) => useUpdateMerchantTaxSettings(selected),
        {
          wrapper: wrapperFor(runtime),
          initialProps: { selected: target },
        },
      );
      act(() => result.current.mutate({ defaultTaxRateId: null }));
      await waitFor(() => expect(requests).toHaveLength(1));
      rerender({ selected: next });
      pending.resolve(json(200, cleared));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(requests[0]?.method).toBe("PATCH");
      expect(requests[0]?.url.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/tax-settings`);
      expect(requests[0]?.body).toEqual({ defaultTaxRateId: null });
      expect(requests[0]?.headers.get("idempotency-key")).toMatch(/^[0-9a-f]{32}$/);
      expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(scope))).toEqual(cleared);
      expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(nextScope))).toEqual(
        nextSettings,
      );
    },
  );

  it("stores the server's selected default rate without losing its mode", async () => {
    const response = { taxSettings: merchantTaxSettings(ids.merchantA, "live", ids.taxRateB) };
    const { runtime, requests } = setup(() => json(200, response));
    const { result } = renderHook(() => useUpdateMerchantTaxSettings(live), {
      wrapper: wrapperFor(runtime),
    });
    act(() => result.current.mutate({ defaultTaxRateId: ids.taxRateB }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests[0]?.body).toEqual({ defaultTaxRateId: ids.taxRateB });
    expect(
      runtime.queryClient.getQueryData(merchantKeys.taxSettings({ ...scope, mode: "live" })),
    ).toEqual(response);
    expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(scope))).toBeUndefined();
  });

  it("retries a failed clear with the same scope, explicit null and idempotency key", async () => {
    let attempt = 0;
    const { runtime, requests } = setup(() =>
      ++attempt === 1 ? Promise.reject(new TypeError("Failed to fetch")) : json(200, cleared),
    );
    const { result, rerender } = renderHook(
      ({ selected }) => useUpdateMerchantTaxSettings(selected),
      {
        wrapper: wrapperFor(runtime),
        initialProps: { selected: target },
      },
    );
    act(() => result.current.mutate({ defaultTaxRateId: null }));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(NetworkError));
    expect(requests).toHaveLength(1);
    rerender({ selected: live });
    act(() => result.current.resubmit());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url.href).toBe(requests[0]?.url.href);
    expect(requests[1]?.body).toEqual({ defaultTaxRateId: null });
    expect(requests[1]?.headers.get("idempotency-key")).toBe(
      requests[0]?.headers.get("idempotency-key"),
    );
  });

  it("retains the cached default when the server denies permission", async () => {
    const { runtime, requests } = setup(() => apiError(403, "forbidden"));
    runtime.queryClient.setQueryData(merchantKeys.taxSettings(scope), original);
    const { result } = renderHook(() => useUpdateMerchantTaxSettings(target), {
      wrapper: wrapperFor(runtime),
    });
    act(() => result.current.mutate({ defaultTaxRateId: null }));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
    expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(scope))).toEqual(original);
    expect(requests).toHaveLength(1);
  });

  it("does not let an older read restore a default that was cleared", async () => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup(
      (request) => (request.method === "PATCH" ? json(200, cleared) : pending.promise),
      { ignoreAbort: true },
    );
    const { result } = renderHook(
      () => ({
        settings: useMerchantTaxSettings(target),
        update: useUpdateMerchantTaxSettings(target),
      }),
      { wrapper: wrapperFor(runtime) },
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => result.current.update.mutate({ defaultTaxRateId: null }));
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
    expect(runtime.queryClient.getQueryData(merchantKeys.taxSettings(scope))).toEqual(cleared);
    await act(async () => {
      pending.resolve(json(200, original));
      await pending.promise;
    });
    await waitFor(() => expect(result.current.settings.fetchStatus).toBe("idle"));
    expect(result.current.settings.data).toEqual(cleared);
  });

  it("does not restore a logged-out session's cache when a pending clear completes", async () => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = setup(() => pending.promise, { ignoreAbort: true });
    runtime.queryClient.setQueryData(merchantKeys.taxSettings(scope), original);
    const { result } = renderHook(() => useUpdateMerchantTaxSettings(target), {
      wrapper: wrapperFor(runtime),
    });
    act(() => result.current.mutate({ defaultTaxRateId: null }));
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => runtime.sessions.end(ids.sessionOne, "logout"));
    await act(async () => {
      pending.resolve(json(200, cleared));
      await pending.promise;
    });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
  });
});
