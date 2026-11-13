// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { productKeys, useInfiniteProducts } from "../../src/hooks/products/index.js";
import { ids, page, product, tokens } from "../support/fixtures.js";
import { createFakeFetch, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const merchantA = { merchantId: ids.merchantA, mode: "test" } as const;

describe("cursor pagination", () => {
  it("follows nextCursor until it is null, in a key separate from ordinary lists", async () => {
    const { fetch, requests } = createFakeFetch((request) =>
      request.url.searchParams.get("cursor") === "page_2"
        ? json(200, page([product(ids.productB, ids.merchantA)], null))
        : json(200, page([product(ids.productA, ids.merchantA)], "page_2")),
    );
    const runtime = createTestRuntime(fetch);
    signIn(runtime, ids.sessionOne, tokens.one);
    const { result } = renderHook(() => useInfiniteProducts(merchantA, { limit: "1" }), {
      wrapper: wrapperFor(runtime),
    });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage().then(() => undefined));
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));

    expect(result.current.hasNextPage).toBe(false);
    expect(requests.map((request) => Object.fromEntries(request.url.searchParams))).toEqual([
      { limit: "1" },
      { limit: "1", cursor: "page_2" },
    ]);
    expect(result.current.data?.pageParams).toEqual([null, "page_2"]);
    const scope = { sessionId: ids.sessionOne, ...merchantA };
    expect(runtime.queryClient.getQueryData(productKeys.list(scope, { limit: "1" }))).toBe(
      undefined,
    );
  });
});
