import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { ApiClient } from "../api/client.js";
import type {
  MerchantModeScope,
  MerchantModeTarget,
  MerchantScope,
  SessionScope,
} from "./scope.js";
import type { SessionCredential, SessionSnapshot, SessionStore } from "./session.js";
import { restoreBrowserSession } from "./session-restore.js";

export interface ApiContextValue {
  readonly client: ApiClient;
  readonly sessions: SessionStore;
}

const ApiContext = createContext<ApiContextValue | null>(null);

/** Provides session metadata to hooks; browser secrets stay in the HttpOnly cookie. */
export function SessionProvider({
  client,
  sessions,
  children,
  restore = true,
}: ApiContextValue & { children: ReactNode; restore?: boolean }) {
  useEffect(() => {
    if (!restore) return;
    const controller = new AbortController();
    void restoreBrowserSession(client, sessions, controller.signal).catch(() => {
      // Authentication/transport failures leave private queries disabled.
    });
    return () => controller.abort();
  }, [client, sessions, restore]);
  const value = useMemo(() => ({ client, sessions }), [client, sessions]);
  return <ApiContext value={value}>{children}</ApiContext>;
}

export function useApiContext(): ApiContextValue {
  const value = use(ApiContext);
  if (!value) throw new Error("useApiContext must be used inside <SessionProvider>.");
  return value;
}

/** Credential lookup for query and mutation functions; throws once the session has ended. */
export function credentialFor(context: ApiContextValue, scope: SessionScope): SessionCredential {
  return context.sessions.credentialFor(scope.sessionId);
}

export function useSession(): SessionSnapshot {
  const { sessions } = useApiContext();
  return useSyncExternalStore(sessions.subscribe, sessions.getSnapshot, sessions.getSnapshot);
}

export function useSessionScope(): SessionScope | null {
  const { sessionId } = useSession();
  return useMemo(() => (sessionId === null ? null : { sessionId }), [sessionId]);
}

/** Null until a session exists and a merchant is selected; dependent queries stay disabled. */
export function useMerchantScope(merchantId: string | null | undefined): MerchantScope | null {
  const { sessionId } = useSession();
  return useMemo(
    () => (sessionId !== null && merchantId ? { sessionId, merchantId } : null),
    [sessionId, merchantId],
  );
}

export function useMerchantModeScope(
  target: MerchantModeTarget | null | undefined,
): MerchantModeScope | null {
  const { sessionId } = useSession();
  const merchantId = target?.merchantId;
  const mode = target?.mode;
  return useMemo(
    () => (sessionId !== null && merchantId && mode ? { sessionId, merchantId, mode } : null),
    [sessionId, merchantId, mode],
  );
}
