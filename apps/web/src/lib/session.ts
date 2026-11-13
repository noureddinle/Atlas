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

export interface SessionStore {
  getSnapshot(): SessionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Runs before snapshot listeners so private caches are cleared before re-render. */
  onSessionEnd(listener: SessionEndListener): () => void;
  /**
   * Consumes a bearer token. Any previous session ends as "replaced"; its token
   * is handed back once so the caller can revoke it server-side.
   */
  establish(session: { sessionId: string; token: string }): { replaced: AuthCredential | null };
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
  readonly token: string;
  readonly controller: AbortController;
  readonly credential: SessionCredential;
}

const anonymous: SessionSnapshot = { status: "anonymous", sessionId: null };
const bearerToken = /^[A-Za-z0-9._~-]+$/;

function detached(token: string): AuthCredential {
  return { authorization: () => `Bearer ${token}` };
}

/**
 * In-memory bearer session. Nothing is written to web storage, so a reload
 * signs the user out locally; the server session expires on its own schedule.
 */
export function createSessionStore(): SessionStore {
  let active: ActiveSession | null = null;
  let snapshot: SessionSnapshot = anonymous;
  const listeners = new Set<() => void>();
  const endListeners = new Set<SessionEndListener>();

  function endActive(reason: SessionEndReason): AuthCredential | null {
    const ended = active;
    if (!ended) return null;
    active = null;
    snapshot =
      reason === "expired"
        ? { status: "expired", sessionId: null, expiredSessionId: ended.sessionId }
        : anonymous;
    // Abort first: in-flight requests for the old session reject instead of resolving into caches.
    ended.controller.abort();
    for (const listener of endListeners) listener(ended.sessionId, reason);
    return detached(ended.token);
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onSessionEnd(listener) {
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },
    establish({ sessionId, token }) {
      if (!bearerToken.test(token)) throw new TypeError("Invalid bearer token");
      const replaced = endActive("replaced");
      const controller = new AbortController();
      const entry: ActiveSession = {
        sessionId,
        token,
        controller,
        credential: {
          sessionId,
          signal: controller.signal,
          authorization: () => `Bearer ${token}`,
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
