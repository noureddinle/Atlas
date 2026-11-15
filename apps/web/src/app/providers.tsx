import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { type ApiClient, type ApiClientOptions, createApiClient } from "../api/client.js";
import { ApiConfigurationError } from "../api/errors.js";
import { bindSessionCache, createQueryClient } from "../lib/query-client.js";
import { createSessionStore, type SessionStore } from "../lib/session.js";
import { SessionProvider } from "../lib/session-provider.js";

export interface AppRuntime {
  readonly queryClient: QueryClient;
  readonly client: ApiClient;
  readonly sessions: SessionStore;
}

/** Used when VITE_API_BASE_URL is unset during `vite` development. */
export const DEVELOPMENT_API_BASE_URL = "http://localhost:3000";

export function apiBaseUrlFromEnv(env: ImportMetaEnv): string {
  const configured = env.VITE_API_BASE_URL?.trim();
  if (configured) return configured;
  if (env.DEV) return DEVELOPMENT_API_BASE_URL;
  throw new ApiConfigurationError("VITE_API_BASE_URL is required for production builds.");
}

/** Wires one query client, API client and session store together. */
export function createAppRuntime(
  options: Partial<Pick<ApiClientOptions, "baseUrl" | "fetch" | "requireHttps">> = {},
): AppRuntime {
  const queryClient = createQueryClient();
  const sessions = createSessionStore();
  const client = createApiClient({
    // Resolved on first request, so a configuration error never blanks the existing pages.
    baseUrl: options.baseUrl ?? (() => apiBaseUrlFromEnv(import.meta.env)),
    requireHttps: options.requireHttps ?? import.meta.env.PROD,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  bindSessionCache(sessions, queryClient);
  return { queryClient, client, sessions };
}

let applicationRuntime: AppRuntime | undefined;

/** The single runtime for the running application (stable across renders). */
export function getAppRuntime(): AppRuntime {
  applicationRuntime ??= createAppRuntime();
  return applicationRuntime;
}

export function AppProviders({
  children,
  runtime = getAppRuntime(),
  restoreSession = true,
}: {
  children: ReactNode;
  runtime?: AppRuntime;
  restoreSession?: boolean;
}) {
  return (
    <QueryClientProvider client={runtime.queryClient}>
      <SessionProvider client={runtime.client} sessions={runtime.sessions} restore={restoreSession}>
        {children}
      </SessionProvider>
    </QueryClientProvider>
  );
}
