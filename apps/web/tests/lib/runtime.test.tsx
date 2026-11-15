import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "../../src/app/providers";
import { createAppRuntime, getAppRuntime } from "../../src/lib/runtime";
import { ids, tokens } from "../support/fixtures";

describe("Next.js server rendering", () => {
  it("isolates session credentials and query caches between server renders", () => {
    const first = getAppRuntime();
    const second = getAppRuntime();
    first.sessions.establish({ sessionId: ids.sessionOne, token: tokens.one });
    first.queryClient.setQueryData(["private"], { merchantId: ids.merchantA });

    expect(first).not.toBe(second);
    expect(first.client).not.toBe(second.client);
    expect(second.sessions.getSnapshot().status).toBe("anonymous");
    expect(second.queryClient.getQueryData(["private"])).toBeUndefined();
  });

  it("does not restore cookies or contact Fastify during server rendering", () => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
    const runtime = createAppRuntime({ baseUrl: "https://app.example.com", fetch });

    expect(
      renderToString(
        <AppProviders runtime={runtime}>
          <main>Dashboard</main>
        </AppProviders>,
      ),
    ).toContain("Dashboard");
    expect(fetch).not.toHaveBeenCalled();
    expect(runtime.sessions.getSnapshot().status).toBe("anonymous");
  });
});
