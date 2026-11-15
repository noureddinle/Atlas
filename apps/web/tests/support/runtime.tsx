import type { ReactNode } from "react";
import { AppProviders, type AppRuntime, createAppRuntime } from "../../src/app/providers.js";

export const API_BASE = "https://api.test";

export function createTestRuntime(
  fetch: (input: string, init: RequestInit) => Promise<Response>,
): AppRuntime {
  return createAppRuntime({ baseUrl: API_BASE, fetch, requireHttps: true });
}

/** renderHook wrapper; created once per render call, so its identity is stable for the test. */
export function wrapperFor(runtime: AppRuntime) {
  return ({ children }: { children: ReactNode }) => (
    <AppProviders runtime={runtime} restoreSession={false}>
      {children}
    </AppProviders>
  );
}

export function signIn(runtime: AppRuntime, sessionId: string, token: string) {
  runtime.sessions.establish({ sessionId, token });
}
