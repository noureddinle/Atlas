import { QueryClient } from "@tanstack/react-query";
import { type ApiRequestError, isTransientError, retryAfterMs } from "../api/errors.js";
import { sessionIdOf, sessionKey } from "./scope.js";
import type { SessionStore } from "./session.js";

declare module "@tanstack/react-query" {
  interface Register {
    // Query functions only call the API client, which throws these types.
    defaultError: ApiRequestError;
  }
}

/**
 * Freshness by resource class. Money state always revalidates on mount and
 * focus; configuration edited through this client can stay fresh longer.
 */
export const freshness = {
  /** Current user and session details. */
  session: { staleTime: 60_000 },
  /** Catalogue, checkout origins, API keys, webhook endpoints, bank accounts. */
  configuration: { staleTime: 5 * 60_000 },
  /** Customers, invoices, subscriptions, members, payment links, audit records. */
  records: { staleTime: 30_000 },
  /** Payments, refunds, payouts, wallets, ledger, settlements, quotes. */
  financial: { staleTime: 0 },
} as const;

export const MAX_READ_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 30_000;

/** Bounded retries for transient read failures only. */
export function shouldRetryRead(failureCount: number, error: ApiRequestError): boolean {
  return failureCount < MAX_READ_RETRIES && isTransientError(error);
}

/** Honours a readable Retry-After; otherwise exponential backoff from 500 ms. */
export function readRetryDelay(failureCount: number, error: ApiRequestError): number {
  const hinted = retryAfterMs(error);
  if (hinted !== null) return Math.min(hinted, MAX_RETRY_DELAY_MS);
  return Math.min(500 * 2 ** failureCount, 5_000);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryRead,
        retryDelay: readRetryDelay,
        staleTime: freshness.records.staleTime,
      },
      // Writes are never replayed implicitly; callers resubmit with the same idempotency key.
      mutations: { retry: false },
    },
  });
}

/** Clears a session's private cache whenever that session ends. Returns the unsubscribe. */
export function bindSessionCache(sessions: SessionStore, queryClient: QueryClient): () => void {
  return sessions.onSessionEnd((sessionId) => clearSessionCache(queryClient, sessionId));
}

/** Cancels and drops every query and mutation that belongs to an ended session. */
export function clearSessionCache(queryClient: QueryClient, sessionId: string): void {
  const filters = { queryKey: sessionKey({ sessionId }) };
  void queryClient.cancelQueries(filters, { revert: false, silent: true });
  queryClient.removeQueries(filters);
  const mutations = queryClient.getMutationCache();
  for (const mutation of mutations.findAll({
    predicate: (candidate) => sessionIdOf(candidate.state.variables) === sessionId,
  })) {
    mutations.remove(mutation);
  }
}
