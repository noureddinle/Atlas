import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveClientOptions } from "../src/client/config.js";
import { HttpTransport } from "../src/http/transport.js";

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const apiKey = `sk_${"a".repeat(32)}`;
const fetcher = vi.fn<typeof fetch>();
function transport() {
  return new HttpTransport(
    resolveClientOptions({
      baseUrl: "https://api.example.invalid",
      merchantId,
      apiKey,
      fetch: fetcher,
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  fetcher.mockImplementation(async () => Response.json({ ok: true }));
});
afterEach(() => vi.useRealTimers());

describe("SDK HTTP transport", () => {
  it("scopes requests to the merchant and encodes query values without losing zero or false", async () => {
    await transport().request({
      method: "GET",
      path: "payments",
      query: { limit: 0, active: false, name: "A & B", omitted: undefined },
    });
    const [input, init] = fetcher.mock.calls[0] ?? [];
    const url = new URL(String(input));
    expect(url.origin).toBe("https://api.example.invalid");
    expect(url.pathname).toBe(`/v1/merchants/${merchantId}/payments`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: "0",
      active: "false",
      name: "A & B",
    });
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${apiKey}`);
    expect(new Headers(init?.headers).has("idempotency-key")).toBe(false);
    expect(init).toMatchObject({ credentials: "omit", redirect: "error", cache: "no-store" });
  });

  it("serializes a mutation and forwards its stable idempotency key", async () => {
    await transport().request(
      { method: "POST", path: "payments", body: { amountMinor: "9007199254740993" } },
      { idempotencyKey: "logical-payment-1" },
    );
    const init = fetcher.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("idempotency-key")).toBe("logical-payment-1");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe('{"amountMinor":"9007199254740993"}');
  });

  it("generates an idempotency key for a mutation when one is not supplied", async () => {
    await transport().request({ method: "DELETE", path: "payments/payment-1" });
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get("idempotency-key")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each([
    "/payments",
    "../other/payments",
    "%2e%2e/other/payments",
    "payments?x=1",
    "payments#x",
    "..\\other",
  ])("rejects unsafe path %s before sending credentials", async (path) => {
    await expect(transport().request({ method: "GET", path })).rejects.toBeInstanceOf(TypeError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each(["", "space key", "header\ninjection", "a".repeat(256)])(
    "rejects unsafe idempotency key %j before I/O",
    async (idempotencyKey) => {
      await expect(
        transport().request({ method: "POST", path: "payments" }, { idempotencyKey }),
      ).rejects.toBeInstanceOf(TypeError);
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("rejects a GET body, non-finite query values and non-serializable request bodies", async () => {
    await expect(
      transport().request({ method: "GET", path: "payments", body: {} }),
    ).rejects.toThrow(TypeError);
    await expect(
      transport().request({ method: "GET", path: "payments", query: { limit: Number.NaN } }),
    ).rejects.toThrow(TypeError);
    await expect(
      transport().request({ method: "POST", path: "payments", body: 1n }),
    ).rejects.toThrow(TypeError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not retry a mutation automatically after a network error", async () => {
    fetcher.mockRejectedValue(new Error("Connection reset"));
    await expect(transport().request({ method: "POST", path: "payments" })).rejects.toMatchObject({
      code: "network_error",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps API errors distinct from transport failures", async () => {
    fetcher.mockResolvedValue(
      Response.json(
        { error: { code: "insufficient_funds", message: "Insufficient funds" } },
        { status: 409 },
      ),
    );
    await expect(transport().request({ method: "POST", path: "payments" })).rejects.toMatchObject({
      statusCode: 409,
      code: "insufficient_funds",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("honors an already-aborted caller signal before fetch", async () => {
    const controller = new AbortController();
    controller.abort(new Error("Caller stopped"));
    await expect(
      transport().request({ method: "GET", path: "payments" }, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: "aborted" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("enforces the deadline even when a custom fetch ignores cancellation", async () => {
    vi.useFakeTimers();
    fetcher.mockImplementation(() => new Promise<Response>(() => {}));
    const check = expect(
      transport().request({ method: "GET", path: "payments" }, { timeoutMs: 10 }),
    ).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10);
    await check;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels an in-flight request when its caller aborts", async () => {
    const controller = new AbortController();
    fetcher.mockImplementation(() => new Promise<Response>(() => {}));
    const check = expect(
      transport().request({ method: "GET", path: "payments" }, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: "aborted" });
    controller.abort(new Error("Caller stopped"));
    await check;
  });
});
