// @vitest-environment happy-dom

import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../src/app/providers.js";
import { useCurrentSession, useLogin, useLogout } from "../../src/hooks/auth/index.js";
import { useProducts } from "../../src/hooks/products/index.js";
import { useSession } from "../../src/lib/session-provider.js";
import {
  browserAuthentication,
  ids,
  page,
  product,
  session,
  tokens,
  user,
} from "../support/fixtures.js";
import { createFakeFetch, Deferred, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const merchantA = { merchantId: ids.merchantA, mode: "test" } as const;

describe("login", () => {
  it("keeps the cookie credential out of JavaScript and caches only sanitized user/session metadata", async () => {
    const { fetch, requests } = createFakeFetch((request) => {
      if (request.url.pathname === "/v1/auth/browser/login") {
        return json(200, browserAuthentication(ids.sessionOne));
      }
      return json(200, { user: user(), session: session(ids.sessionOne) });
    });
    const runtime = createTestRuntime(fetch);
    const { result } = renderHook(
      () => ({ login: useLogin(), current: useCurrentSession(), session: useSession() }),
      { wrapper: wrapperFor(runtime) },
    );

    await act(() =>
      result.current.login.mutateAsync({ email: "merchant@example.test", password: "pw" }),
    );

    expect(result.current.session).toEqual({ status: "authenticated", sessionId: ids.sessionOne });
    await waitFor(() =>
      expect(result.current.login.data).toEqual({
        status: "authenticated",
        user: user(),
        session: session(ids.sessionOne),
      }),
    );
    await waitFor(() => expect(result.current.current.data?.session.id).toBe(ids.sessionOne));
    // Seeded from the login response; no extra round trip while fresh.
    expect(requests.map((request) => request.url.pathname)).toEqual(["/v1/auth/browser/login"]);
    const cached = JSON.stringify([
      runtime.queryClient
        .getQueryCache()
        .getAll()
        .map((query) => [query.queryKey, query.state]),
      runtime.queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state.data),
    ]);
    expect(cached).not.toContain(tokens.one);
  });

  it("does not cache the one-time MFA challenge token", async () => {
    const challengeToken = "challenge-0123456789abcdefghijklmnopqrstuvwxyz";
    const { fetch } = createFakeFetch(() =>
      json(200, { mfaRequired: true, challengeToken, expiresAt: "2026-11-13T10:05:00.000Z" }),
    );
    const runtime = createTestRuntime(fetch);
    const { result } = renderHook(() => useLogin(), { wrapper: wrapperFor(runtime) });

    const outcome = await act(() =>
      result.current.mutateAsync({ email: "merchant@example.test", password: "pw" }),
    );

    expect(outcome).toEqual({ status: "mfa_required", expiresAt: "2026-11-13T10:05:00.000Z" });
    expect(runtime.sessions.getSnapshot().status).toBe("anonymous");
    expect(JSON.stringify(runtime.queryClient.getQueryCache().getAll())).not.toContain(
      challengeToken,
    );
  });
});

describe("logout and session replacement", () => {
  it("cancels private reads, clears the cache and revokes with the old credential", async () => {
    const productsResponse = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch((request) =>
      request.url.pathname === "/v1/auth/logout"
        ? json(202, { accepted: true })
        : productsResponse.promise,
    );
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { result } = renderHook(
      () => ({ products: useProducts(merchantA), logout: useLogout() }),
      { wrapper: wrapperFor(runtime) },
    );
    await waitFor(() => expect(requests).toHaveLength(1));

    const outcome = await act(() => result.current.logout.mutateAsync());

    expect(outcome).toEqual({ serverRevoked: true });
    expect(requests[0]?.init.signal?.aborted).toBe(true);
    expect(requests[1]?.url.pathname).toBe("/v1/auth/logout");
    expect(requests[1]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
    expect(runtime.sessions.getSnapshot().status).toBe("anonymous");
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
    expect(result.current.products.data).toBeUndefined();
    expect(result.current.products.fetchStatus).toBe("idle");
  });

  it("never lets a late response from the old session reach the new session", async () => {
    const stale = new Deferred<Response>();
    const { fetch } = createFakeFetch(
      (request) =>
        request.headers.get("authorization") === `Bearer ${tokens.one}`
          ? stale.promise
          : json(200, page([product(ids.productB, ids.merchantA)])),
      { ignoreAbort: true },
    );
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { result } = renderHook(() => useProducts(merchantA), { wrapper: wrapperFor(runtime) });
    await waitFor(() => expect(result.current.isFetching).toBe(true));

    act(() => signIn(runtime, ids.sessionTwo, tokens.two));
    await waitFor(() => expect(result.current.data?.items[0]?.id).toBe(ids.productB));
    stale.resolve(json(200, page([product(ids.productA, ids.merchantA)])));
    await act(() => stale.promise.then(() => undefined));

    expect(result.current.data?.items[0]?.id).toBe(ids.productB);
    expect(
      runtime.queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] }),
    ).toEqual([]);
  });
});

describe("browser bootstrap", () => {
  it("restores the cookie session on mount before enabling private queries", async () => {
    const { fetch, requests } = createFakeFetch((request) =>
      request.url.pathname === "/v1/auth/browser/session"
        ? json(200, browserAuthentication(ids.sessionOne))
        : json(200, page([])),
    );
    const runtime = createTestRuntime(fetch);
    const { result } = renderHook(
      () => ({ session: useSession(), products: useProducts(merchantA) }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <AppProviders runtime={runtime}>{children}</AppProviders>
        ),
      },
    );
    await waitFor(() => expect(result.current.session.sessionId).toBe(ids.sessionOne));
    await waitFor(() => expect(result.current.products.isSuccess).toBe(true));
    expect(requests[0]?.url.pathname).toBe("/v1/auth/browser/session");
    expect(requests[0]?.init.credentials).toBe("include");
    expect(requests[1]?.headers.get("x-session-id")).toBe(ids.sessionOne);
    expect(requests[1]?.headers.has("authorization")).toBe(false);
  });
});
