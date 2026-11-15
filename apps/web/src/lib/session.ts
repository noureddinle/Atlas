import { CsrfTokenSchema, UuidSchema } from "@software/contract";
import type { AuthCredential } from "../api/client.js";
import { ScopeUnavailableError } from "../api/errors.js";

/** A credential bound to one session; aborted and inert once that session ends. */
export interface SessionCredential extends AuthCredential {
  readonly sessionId: string;
  readonly signal: AbortSignal;
}

/** Contains no credential material, so it is safe to render, log or compare. */
export type SessionSnapshot =
  | { readonly status: "anonymous"; readonly sessionId: null }
  | { readonly status: "expired"; readonly sessionId: null; readonly expiredSessionId: string }
  | { readonly status: "authenticated"; readonly sessionId: string };

export type SessionEndReason =
  | "logout"
  | "expired"
  | "replaced"
  | "revoked"
  | "credentials_changed";

export type SessionEndListener = (sessionId: string, reason: SessionEndReason) => void;

export type SessionMaterial = { sessionId: string } & (
  | { token: string; csrfToken?: never }
  | { csrfToken: string; token?: never }
);

export interface SessionStore {
  /** Changes whenever session state changes; guards asynchronous restoration. */
  revision(): number;
  cancelRestore(): void;
  getSnapshot(): SessionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Runs before snapshot listeners so private caches are cleared before re-render. */
  onSessionEnd(listener: SessionEndListener): () => void;
  /**
   * Installs cookie session metadata or an explicit bearer credential. The previous
   * credential is returned for callers that need to revoke a legacy bearer session.
   */
  establish(session: SessionMaterial): { replaced: AuthCredential | null };
  /**
   * Ends the session if it is still current. Returns a detached credential,
   * not tied to the ended session's abort signal, for a final revoke call.
   */
  end(sessionId: string, reason: SessionEndReason): AuthCredential | null;
  isCurrent(sessionId: string): boolean;
  /** Throws ScopeUnavailableError unless `sessionId` is the current session. */
  credentialFor(sessionId: string): SessionCredential;
}

interface ActiveSession {
  readonly sessionId: string;
  readonly material: SessionMaterial;
  readonly controller: AbortController;
  readonly credential: SessionCredential;
}

const anonymous: SessionSnapshot = { status: "anonymous", sessionId: null };
const bearerToken = /^[A-Za-z0-9._~-]+$/;

function detached(material: SessionMaterial): AuthCredential {
  if (material.csrfToken !== undefined) {
    const { sessionId, csrfToken } = material;
    return { authorization: () => undefined, cookieSession: () => ({ sessionId, csrfToken }) };
  }
  const token = material.token;
  return { authorization: () => `Bearer ${token}` };
}

/**
 * In-memory session metadata and CSRF proof. Browser session credentials remain
 * in the HttpOnly cookie. Bearer credentials are supported for explicit API clients.
 */
export function createSessionStore(): SessionStore {
  let active: ActiveSession | null = null;
  let revision = 0;
  let snapshot: SessionSnapshot = anonymous;
  const listeners = new Set<() => void>();
  const endListeners = new Set<SessionEndListener>();

  function endActive(reason: SessionEndReason): AuthCredential | null {
    const ended = active;
    if (!ended) return null;
    active = null;
    revision++;
    snapshot =
      reason === "expired"
        ? { status: "expired", sessionId: null, expiredSessionId: ended.sessionId }
        : anonymous;
    // Abort first: in-flight requests for the old session reject instead of resolving into caches.
    ended.controller.abort();
    for (const listener of endListeners) listener(ended.sessionId, reason);
    return detached(ended.material);
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  return {
    revision: () => revision,
    cancelRestore() {
      revision++;
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onSessionEnd(listener) {
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },
    establish(material) {
      const { sessionId } = material;
      if (material.csrfToken !== undefined) {
        UuidSchema.parse(sessionId);
        CsrfTokenSchema.parse(material.csrfToken);
      } else if (!bearerToken.test(material.token)) throw new TypeError("Invalid bearer token");
      const storedMaterial = { ...material };
      const replaced = endActive("replaced");
      revision++;
      const controller = new AbortController();
      const entry: ActiveSession = {
        sessionId,
        material: storedMaterial,
        controller,
        credential: {
          sessionId,
          signal: controller.signal,
          ...detached(storedMaterial),
          // Only the credential that is still current can expire the session.
          reportUnauthorized: () => {
            if (active === entry) {
              endActive("expired");
              notify();
            }
          },
        },
      };
      active = entry;
      snapshot = { status: "authenticated", sessionId };
      notify();
      return { replaced };
    },
    end(sessionId, reason) {
      if (active?.sessionId !== sessionId) return null;
      const ended = endActive(reason);
      notify();
      return ended;
    },
    isCurrent: (sessionId) => active?.sessionId === sessionId,
    credentialFor(sessionId) {
      if (active?.sessionId !== sessionId) throw new ScopeUnavailableError();
      return active.credential;
    },
  };
}
