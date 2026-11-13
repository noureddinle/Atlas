import type { EnvironmentMode } from "@software/contract";
import type { QueryKey } from "@tanstack/react-query";

/** The server session id. Not a credential: the bearer token never appears in keys. */
export interface SessionScope {
  readonly sessionId: string;
}

export interface MerchantScope extends SessionScope {
  readonly merchantId: string;
}

export interface MerchantModeScope extends MerchantScope {
  readonly mode: EnvironmentMode;
}

/** What a consumer selects; the session is added from the session provider. */
export interface MerchantModeTarget {
  readonly merchantId: string;
  readonly mode: EnvironmentMode;
}

export function sessionKey(scope: SessionScope) {
  return ["session", scope.sessionId] as const;
}

export function merchantKey(scope: MerchantScope) {
  return ["session", scope.sessionId, "merchant", scope.merchantId] as const;
}

export function merchantModeKey(scope: MerchantModeScope) {
  return ["session", scope.sessionId, "merchant", scope.merchantId, scope.mode] as const;
}

export function keyStartsWith(key: QueryKey, prefix: QueryKey): boolean {
  return prefix.length <= key.length && prefix.every((part, index) => key[index] === part);
}

/**
 * Placeholder data for filter or page changes within one scope. A different
 * session, merchant, mode or resource yields no placeholder, so another
 * scope's records are never shown while the new scope loads.
 */
export function keepPreviousWithin(prefix: QueryKey) {
  return <T>(
    previousData: T | undefined,
    previousQuery: { queryKey: QueryKey } | undefined,
  ): T | undefined =>
    previousQuery !== undefined && keyStartsWith(previousQuery.queryKey, prefix)
      ? previousData
      : undefined;
}

const capabilityHandles = new Map<string, string>();

/**
 * Opaque, per-page-load stand-in for a capability token (such as a checkout
 * token) so the token itself never appears in query keys or devtools.
 */
export function capabilityKey(token: string): string {
  let handle = capabilityHandles.get(token);
  if (handle === undefined) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    handle = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    capabilityHandles.set(token, handle);
  }
  return handle;
}

/** Session id captured in a mutation's variables, if any. */
export function sessionIdOf(variables: unknown): string | null {
  if (typeof variables !== "object" || variables === null || !("scope" in variables)) return null;
  const scope = variables.scope;
  if (typeof scope !== "object" || scope === null || !("sessionId" in scope)) return null;
  return typeof scope.sessionId === "string" ? scope.sessionId : null;
}
