import { authContract, pricesContract, productsContract } from "@software/contract";
import { describe, expect, it, vi } from "vitest";
import { type AuthCredential, createApiClient, parseApiBaseUrl } from "../../src/api/client.js";
import {
  ApiConfigurationError,
  ApiError,
  isForbiddenError,
  isTransientError,
  NetworkError,
  RequestAbortedError,
  ResponseValidationError,
} from "../../src/api/errors.js";
import { ids, page, product } from "../support/fixtures.js";
import { apiError, createFakeFetch, Deferred, json } from "../support/http.js";

const target = { merchantId: ids.merchantA, mode: "test" } as const;

function credential(overrides: Partial<AuthCredential> = {}): AuthCredential {
  return { authorization: () => "Bearer secret-token", ...overrides };
}

describe("request construction", () => {
  it("sends bearer auth, the submission's idempotency key and a JSON body", async () => {
    const created = { product: product(ids.productA, ids.merchantA) };
    const { fetch, requests } = createFakeFetch(() => json(201, created));
    const client = createApiClient({ baseUrl: "https://api.test/base/", fetch });

    const result = await client.request(productsContract.create, {
      auth: credential(),
      params: target,
      body: { name: "Tea" },
      idempotencyKey: "submission-key-1",
    });

    expect(result).toEqual(created);
    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url.pathname).toBe(`/base/v1/merchants/${ids.merchantA}/test/products`);
    expect(request?.headers.get("authorization")).toBe("Bearer secret-token");
    expect(request?.headers.get("idempotency-key")).toBe("submission-key-1");
    expect(request?.headers.get("content-type")).toBe("application/json");
    expect(request?.body).toEqual({ name: "Tea" });
    expect(request?.init.credentials).toBe("omit");
  });

  it("encodes path segments and keeps query values as strings", async () => {
    const { fetch, requests } = createFakeFetch(() => json(200, page([])));
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    await client.request(pricesContract.list, {
      auth: credential(),
      params: { ...target, productId: "a/b?c" },
      query: { limit: "25", active: "false", cursor: "next_9" },
    });

    const url = requests[0]?.url;
    expect(url?.pathname).toBe(`/v1/merchants/${ids.merchantA}/test/products/a%2Fb%3Fc/prices`);
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      limit: "25",
      active: "false",
      cursor: "next_9",
    });
    expect(requests[0]?.headers.has("idempotency-key")).toBe(false);
  });

  it("sends a JSON {} body for empty-body actions and no auth on public routes", async () => {
    const { fetch, requests } = createFakeFetch(() => json(202, { accepted: true }));
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    await client.request(authContract.requestPasswordReset, {
      body: { email: "merchant@example.test" },
    });
    await client.request(authContract.logout, { auth: credential(), body: {} });

    expect(requests[0]?.headers.has("authorization")).toBe(false);
    expect(requests[1]?.body).toEqual({});
  });
});

describe("responses", () => {
  it("preserves money strings beyond Number.MAX_SAFE_INTEGER", async () => {
    const price = {
      id: ids.productB,
      productId: ids.productA,
      planId: null,
      merchantId: ids.merchantA,
      mode: "test",
      currency: "MAD",
      unitAmountMinor: "9007199254740993",
      active: true,
      metadata: {},
      createdAt: "2026-11-13T10:00:00.000Z",
      updatedAt: "2026-11-13T10:00:00.000+01:00",
      pricingType: "one_time",
      billingInterval: null,
      intervalCount: null,
    };
    const { fetch } = createFakeFetch(() => json(200, { price }));
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    const result = await client.request(pricesContract.get, {
      auth: credential(),
      params: { ...target, productId: ids.productA, priceId: ids.productB },
    });

    expect(result.price.unitAmountMinor).toBe("9007199254740993");
    expect(result.price.updatedAt).toBe("2026-11-13T10:00:00.000+01:00");
    expect(result.price.planId).toBeNull();
  });

  it("parses the error envelope and a readable Retry-After", async () => {
    const { fetch } = createFakeFetch(() =>
      json(429, { error: { code: "rate_limited", message: "Slow down." } }, { "retry-after": "3" }),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    const error = await client
      .request(productsContract.list, { auth: credential(), params: target })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 429,
      code: "rate_limited",
      message: "Slow down.",
      retryAfterMs: 3000,
      operationId: "productsList",
    });
    expect(isTransientError(error)).toBe(true);
  });

  it("reports 401 to the credential, unless the operation opts out; 403 never reports", async () => {
    const reportUnauthorized = vi.fn();
    const responses = [
      apiError(401, "unauthorized"),
      apiError(401, "unauthorized"),
      apiError(403, "forbidden"),
    ];
    const { fetch } = createFakeFetch(() => responses.shift() ?? apiError(500, "internal_error"));
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const auth = credential({ reportUnauthorized });

    await expect(
      client.request(productsContract.list, { auth, params: target }),
    ).rejects.toMatchObject({ status: 401 });
    expect(reportUnauthorized).toHaveBeenCalledTimes(1);

    await expect(
      client.request(authContract.changePassword, {
        auth,
        body: { currentPassword: "wrong", newPassword: "a-long-new-password" },
        expireOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(reportUnauthorized).toHaveBeenCalledTimes(1);

    const forbidden = await client
      .request(productsContract.list, { auth, params: target })
      .catch((caught: unknown) => caught);
    expect(isForbiddenError(forbidden)).toBe(true);
    expect(reportUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("rejects success bodies that break the contract without echoing values", async () => {
    const { fetch } = createFakeFetch(() =>
      json(200, {
        items: [{ ...product(ids.productA, ids.merchantA), name: 42 }],
        nextCursor: null,
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    const error = await client
      .request(productsContract.list, { auth: credential(), params: target })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ResponseValidationError);
    expect(error).toMatchObject({ reason: "schema_mismatch", status: 200 });
    const issues = error instanceof ResponseValidationError ? error.issues : [];
    expect(issues[0]?.path).toEqual(["items", 0, "name"]);
    expect(JSON.stringify(issues)).not.toContain("42");
    expect(isTransientError(error)).toBe(false);
  });

  it("rejects undeclared success statuses and non-API error bodies", async () => {
    const responses = [
      json(200, { product: product(ids.productA, ids.merchantA) }),
      new Response("<html>Bad gateway</html>", { status: 502 }),
    ];
    const { fetch } = createFakeFetch(() => responses.shift() ?? apiError(500, "internal_error"));
    const client = createApiClient({ baseUrl: "https://api.test", fetch });

    await expect(
      client.request(productsContract.create, {
        auth: credential(),
        params: target,
        body: { name: "Tea" },
        idempotencyKey: "k",
      }),
    ).rejects.toMatchObject({ reason: "unexpected_status", status: 200 });

    const gateway = await client
      .request(productsContract.list, { auth: credential(), params: target })
      .catch((caught: unknown) => caught);
    expect(gateway).toMatchObject({ reason: "invalid_json", status: 502 });
    // A proxy outage is transient even though it is not an API envelope.
    expect(isTransientError(gateway)).toBe(true);
  });

  it("wraps transport failures as NetworkError", async () => {
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    await expect(
      client.request(productsContract.list, { auth: credential(), params: target }),
    ).rejects.toBeInstanceOf(NetworkError);
  });
});

describe("cancellation", () => {
  it("propagates the caller's AbortSignal", async () => {
    const pending = new Deferred<Response>();
    const { fetch } = createFakeFetch(() => pending.promise);
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const controller = new AbortController();

    const request = client.request(productsContract.list, {
      auth: credential(),
      params: target,
      signal: controller.signal,
    });
    controller.abort();

    await expect(request).rejects.toMatchObject({ reason: "cancelled" });
    await expect(request).rejects.toBeInstanceOf(RequestAbortedError);
  });

  it("discards a response that arrives after its session ended", async () => {
    const pending = new Deferred<Response>();
    const { fetch } = createFakeFetch(() => pending.promise, { ignoreAbort: true });
    const client = createApiClient({ baseUrl: "https://api.test", fetch });
    const session = new AbortController();

    const request = client.request(productsContract.list, {
      auth: credential({ signal: session.signal }),
      params: target,
    });
    session.abort();
    pending.resolve(json(200, page([product(ids.productA, ids.merchantA)])));

    await expect(request).rejects.toMatchObject({ reason: "session_ended" });
  });
});

describe("base URL", () => {
  it("accepts an origin with a path prefix and strips trailing slashes", () => {
    expect(parseApiBaseUrl("https://api.example.com/edge/").href).toBe(
      "https://api.example.com/edge",
    );
  });

  it.each([
    "api.example.com",
    "ftp://api.example.com",
    "https://user:pass@api.example.com",
    "https://api.example.com/?x=1",
    "https://api.example.com/#frag",
  ])("rejects %s", (raw) => {
    expect(() => parseApiBaseUrl(raw)).toThrow(ApiConfigurationError);
  });

  it("requires HTTPS when asked, except on loopback", () => {
    expect(() => parseApiBaseUrl("http://api.example.com", { requireHttps: true })).toThrow(
      ApiConfigurationError,
    );
    expect(parseApiBaseUrl("http://localhost:3000", { requireHttps: true }).host).toBe(
      "localhost:3000",
    );
  });

  it("surfaces configuration errors on first request without calling fetch", async () => {
    const fetch = vi.fn();
    const client = createApiClient({ baseUrl: "not a url", fetch });
    await expect(
      client.request(productsContract.list, { auth: credential(), params: target }),
    ).rejects.toBeInstanceOf(ApiConfigurationError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
