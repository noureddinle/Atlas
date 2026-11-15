import type { ResourceChangeTarget as ContractResourceChangeTarget } from "@software/contract";

export type { ResourceChangeKind } from "@software/contract";

export type ResourceChangeTarget = Readonly<ContractResourceChangeTarget>;

export interface ResourceChangeWaitOptions {
  readonly signal: AbortSignal;

  /** Maximum wait before refreshing state and authorization anyway. */
  readonly timeoutMs: number;
}

export interface ResourceChangeSubscription {
  /**
   * Resolves when a change is pending, a new change arrives, or time expires.
   *
   * Changes received between waits remain pending. Repeated changes may
   * coalesce into one wakeup. Only one concurrent wait is allowed.
   *
   * Rejects when the signal aborts or the subscription closes.
   */
  wait(options: ResourceChangeWaitOptions): Promise<void>;

  /** Releases this subscription and rejects any pending wait. Idempotent. */
  close(): void;
}

export interface ResourceChangeSource {
  /**
   * Subscribe before the read used for the first frame. An authorized preflight
   * may run first, followed by subscribe and reread to reconcile intervening changes.
   * Changes received during a read remain available to the next wait.
   */
  subscribe(target: ResourceChangeTarget): ResourceChangeSubscription;
}
