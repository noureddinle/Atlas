import type { QueryClient } from "@tanstack/react-query";
import { type ApiClient, type ApiClientOptions, createApiClient } from "../api/client";
import { apiBaseUrlFromEnv } from "./environment";
import { bindSessionCache, createQueryClient } from "./query-client";
import { createSessionStore, type SessionStore } from "./session";

export interface AppRuntime {
  readonly queryClient: QueryClient;
  readonly client: ApiClient;
  readonly sessions: SessionStore;
}

/** Wires one query client, API client and in-memory session store together. */
export function createAppRuntime(
  options: Partial<Pick<ApiClientOptions, "baseUrl" | "fetch" | "requireHttps">> = {},
): AppRuntime {
  const queryClient = createQueryClient();
  const sessions = createSessionStore();
  const client = createApiClient({
    baseUrl:
      options.baseUrl ??
      (() =>
        apiBaseUrlFromEnv(
          {
            // Static property access allows Next.js to inline the public build value.
            NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
            NODE_ENV: process.env.NODE_ENV,
          },
          typeof window === "undefined" ? undefined : window.location.origin,
        )),
    requireHttps: options.requireHttps ?? process.env.NODE_ENV === "production",
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  bindSessionCache(sessions, queryClient);
  return { queryClient, client, sessions };
}

let browserRuntime: AppRuntime | undefined;

/** Server renders never share private state; browser navigation reuses its runtime. */
export function getAppRuntime(): AppRuntime {
  if (typeof window === "undefined") return createAppRuntime();
  browserRuntime ??= createAppRuntime();
  return browserRuntime;
}
