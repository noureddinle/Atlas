import { afterEach, describe, expect, it, vi } from "vitest";
import { AtlasApiError, AtlasTransportError } from "../src/http/errors.js";
import { readJsonResponse } from "../src/http/response.js";

afterEach(() => vi.useRealTimers());

describe("SDK HTTP response handling", () => {
  it("preserves large monetary values as strings", async () => {
    const data = { amountMinor: "9007199254740993" };
    expect(await readJsonResponse(Response.json(data))).toEqual(data);
  });

  it("accepts structured JSON media types", async () => {
    const response = new Response('{"ok":true}', {
      headers: { "content-type": "application/problem+json; charset=utf-8" },
    });
    expect(await readJsonResponse(response)).toEqual({ ok: true });
  });

  it("accepts an empty 204 response", async () => {
    expect(await readJsonResponse(new Response(null, { status: 204 }))).toBeUndefined();
  });

  it.each([
    new Response("not JSON", { headers: { "content-type": "application/json" } }),
    new Response('{"ok":true}', { headers: { "content-type": "text/html" } }),
  ])("rejects an invalid successful response", async (response) => {
    await expect(readJsonResponse(response)).rejects.toBeInstanceOf(AtlasTransportError);
  });

  it("preserves a structured API error", async () => {
    const error = await readJsonResponse(
      Response.json(
        {
          error: { code: "access_denied", message: "Access denied" },
        },
        { status: 403 },
      ),
    ).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(AtlasApiError);
    expect(error).toMatchObject({
      statusCode: 403,
      code: "access_denied",
      message: "Access denied",
    });
  });

  it("uses a safe generic error for a non-JSON upstream failure", async () => {
    await expect(
      readJsonResponse(new Response("private server details", { status: 502 })),
    ).rejects.toMatchObject({
      statusCode: 502,
      code: "http_error",
      message: "Atlas request failed (HTTP 502).",
    });
  });

  it.each([
    ["10", 10_000],
    ["0", 0],
    ["Tue, 24 Nov 2026 10:00:03 GMT", 3000],
    ["Tue, 24 Nov 2026 09:59:00 GMT", 0],
    ["-1", undefined],
    ["1.5", undefined],
    ["999999999999999999999999", undefined],
    ["not-a-date", undefined],
  ])("handles Retry-After %s", async (header, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
    await expect(
      readJsonResponse(
        Response.json(
          { error: { code: "rate_limited", message: "Try again later" } },
          { status: 429, headers: { "retry-after": header } },
        ),
      ),
    ).rejects.toMatchObject({ retryAfterMs: expected });
  });
});
