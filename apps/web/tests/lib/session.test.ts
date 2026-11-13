import { productsContract } from "@software/contract";
import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../src/api/client.js";
import {
  ApiError,
  NetworkError,
  RequestAbortedError,
  ResponseValidationError,
  ScopeUnavailableError,
} from "../../src/api/errors.js";
import {
  bindSessionCache,
  createQueryClient,
  readRetryDelay,
  shouldRetryRead,
} from "../../src/lib/query-client.js";
import { createSessionStore } from "../../src/lib/session.js";
import { ids, page, tokens } from "../support/fixtures.js";
import { apiError, createFakeFetch, Deferred, json } from "../support/http.js";

const target = { merchantId: ids.merchantA, mode: "test" } as const;

describe("session store", () => {
  it("keeps the token out of the credential's enumerable surface", () => {
    const sessions = createSessionStore();
    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    const credential = sessions.credentialFor(ids.sessionOne);

    expect(credential.authorization()).toBe(`Bearer ${tokens.one}`);
    expect(JSON.stringify(credential)).not.toContain(tokens.one);
    expect(JSON.stringify(sessions.getSnapshot())).not.toContain(tokens.one);
  });

  it("a delayed 401 from a replaced session cannot expire the new one", async () => {
    const sessions = createSessionStore();
    const oldResponse = new Deferred<Response>();
    const { fetch } = createFakeFetch(() => oldResponse.promise, { ignoreAbort: true });
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    const stale = client.request(productsContract.list, {
      auth: sessions.credentialFor(ids.sessionOne),
      params: target,
    });
    const { replaced } = sessions.establish({ sessionId: ids.sessionTwo, token: tokens.two });
    expect(replaced?.authorization()).toBe(`Bearer ${tokens.one}`);

    oldResponse.resolve(apiError(401, "unauthorized"));
    await expect(stale).rejects.toBeInstanceOf(RequestAbortedError);
    expect(sessions.getSnapshot()).toEqual({ status: "authenticated", sessionId: ids.sessionTwo });
  });

  it("a 401 for the current credential expires the session and aborts its requests", async () => {
    const sessions = createSessionStore();
    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    const credential = sessions.credentialFor(ids.sessionOne);
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetch: createFakeFetch(() => apiError(401, "unauthorized")).fetch,
    });

    await expect(
      client.request(productsContract.list, { auth: credential, params: target }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(sessions.getSnapshot()).toEqual({
      status: "expired",
      sessionId: null,
      expiredSessionId: ids.sessionOne,
    });
    expect(credential.signal.aborted).toBe(true);
    expect(() => sessions.credentialFor(ids.sessionOne)).toThrow(ScopeUnavailableError);
  });

  it("notifies session-end listeners before snapshot listeners", () => {
    const sessions = createSessionStore();
    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    const order: string[] = [];
    sessions.onSessionEnd((sessionId, reason) => order.push(`end:${sessionId}:${reason}`));
    sessions.subscribe(() => order.push(`snapshot:${sessions.getSnapshot().status}`));

    expect(sessions.end(ids.sessionTwo, "logout")).toBeNull();
    const detached = sessions.end(ids.sessionOne, "logout");

    expect(order).toEqual([`end:${ids.sessionOne}:logout`, "snapshot:anonymous"]);
    // The detached credential can still revoke server-side; it has no session signal.
    expect(detached?.authorization()).toBe(`Bearer ${tokens.one}`);
    expect(detached?.signal).toBeUndefined();
  });
});

describe("session cache lifecycle", () => {
  it("cancels and removes only the ended session's queries and mutations", async () => {
    const sessions = createSessionStore();
    const queryClient = createQueryClient();
    bindSessionCache(sessions, queryClient);
    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });

    let observedSignal: AbortSignal | undefined;
    const inFlight = queryClient.fetchQuery({
      queryKey: ["session", ids.sessionOne, "merchant", ids.merchantA, "test", "products"],
      queryFn: ({ signal }) => {
        observedSignal = signal;
        return new Promise<never>(() => undefined);
      },
    });
    queryClient.setQueryData(["session", ids.sessionTwo, "users", "me"], { kept: true });
    queryClient.setQueryData(["public", "payment-links", "spring-sale"], { kept: true });
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => new Promise<never>(() => undefined),
    });
    void mutation.execute({ scope: { sessionId: ids.sessionOne }, input: {}, idempotencyKey: "k" });

    sessions.end(ids.sessionOne, "logout");
    await inFlight.catch(() => undefined);

    expect(observedSignal?.aborted).toBe(true);
    expect(queryClient.getQueryCache().findAll({ queryKey: ["session", ids.sessionOne] })).toEqual(
      [],
    );
    expect(queryClient.getQueryData(["session", ids.sessionTwo, "users", "me"])).toEqual({
      kept: true,
    });
    expect(queryClient.getQueryData(["public", "payment-links", "spring-sale"])).toEqual({
      kept: true,
    });
    expect(queryClient.getMutationCache().getAll()).not.toContain(mutation);
  });
});

describe("read retry policy", () => {
  const api = (status: number, code: "rate_limited" | "forbidden" | "unauthorized") =>
    new ApiError({ status, code, message: "x", operationId: "op", retryAfterMs: null });

  it("retries transient failures a bounded number of times", () => {
    const network = new NetworkError("op");
    expect(shouldRetryRead(0, network)).toBe(true);
    expect(shouldRetryRead(1, network)).toBe(true);
    expect(shouldRetryRead(2, network)).toBe(false);
    expect(shouldRetryRead(0, api(429, "rate_limited"))).toBe(true);
  });

  it("never retries cancellation, credentials, permissions or contract mismatches", () => {
    expect(shouldRetryRead(0, new RequestAbortedError("op", "cancelled"))).toBe(false);
    expect(shouldRetryRead(0, api(401, "unauthorized"))).toBe(false);
    expect(shouldRetryRead(0, api(403, "forbidden"))).toBe(false);
    expect(shouldRetryRead(0, new ScopeUnavailableError())).toBe(false);
    expect(
      shouldRetryRead(
        0,
        new ResponseValidationError({ status: 200, operationId: "op", reason: "schema_mismatch" }),
      ),
    ).toBe(false);
  });

  it("waits for a readable Retry-After, capped", () => {
    const limited = new ApiError({
      status: 429,
      code: "rate_limited",
      message: "x",
      operationId: "op",
      retryAfterMs: 4000,
    });
    expect(readRetryDelay(0, limited)).toBe(4000);
    expect(readRetryDelay(1, new NetworkError("op"))).toBe(1000);
  });

  it("does not retry mutations by default", () => {
    expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});

describe("query cancellation", () => {
  it("passes the query's AbortSignal to fetch", async () => {
    const sessions = createSessionStore();
    sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    const pending = new Deferred<Response>();
    const { fetch, requests } = createFakeFetch(() => pending.promise);
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const queryClient = createQueryClient();
    const queryKey = ["session", ids.sessionOne, "products"];

    const result = queryClient.fetchQuery({
      queryKey,
      queryFn: ({ signal }) =>
        client.request(productsContract.list, {
          auth: sessions.credentialFor(ids.sessionOne),
          params: target,
          signal,
        }),
    });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await queryClient.cancelQueries({ queryKey });

    expect(requests[0]?.init.signal?.aborted).toBe(true);
    await expect(result).rejects.toBeDefined();
    pending.resolve(json(200, page([])));
  });
});
