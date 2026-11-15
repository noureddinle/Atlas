"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { type AppRuntime, getAppRuntime } from "../lib/runtime";
import { SessionProvider } from "../lib/session-provider";

export { type AppRuntime, createAppRuntime, getAppRuntime } from "../lib/runtime";

export function AppProviders({
  children,
  runtime,
  restoreSession = true,
}: {
  children: ReactNode;
  runtime?: AppRuntime;
  restoreSession?: boolean;
}) {
  const [initialRuntime] = useState(() => runtime ?? getAppRuntime());
  const activeRuntime = runtime ?? initialRuntime;
  return (
    <QueryClientProvider client={activeRuntime.queryClient}>
      <SessionProvider
        client={activeRuntime.client}
        sessions={activeRuntime.sessions}
        restore={restoreSession}
      >
        {children}
      </SessionProvider>
    </QueryClientProvider>
  );
}
