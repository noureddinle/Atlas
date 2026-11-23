import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import type {
  ResourceChangeSource,
  ResourceChangeSubscription,
  ResourceChangeTarget,
} from "./types.js";

interface Subscription extends ResourceChangeSubscription {
  wake(): void;
}

interface Waiter {
  resolve(): void;
  reject(reason: unknown): void;
}

function targetKey(target: ResourceChangeTarget): string {
  // Verification evidence stays isolated by provider environment (sandbox/production).
  return JSON.stringify(
    target.resource === "verification_case"
      ? [
          target.resource,
          target.merchantId.toLowerCase(),
          target.providerEnvironment,
          target.resourceId.toLowerCase(),
        ]
      : [target.resource, target.merchantId.toLowerCase(), target.resourceId.toLowerCase()],
  );
}

function createSubscription(release: () => void): Subscription {
  let closed = false;
  let pending = false;
  let waiter: Waiter | undefined;

  return {
    wake() {
      if (closed) return;

      if (waiter) waiter.resolve();
      else pending = true;
    },

    async wait({ signal, timeoutMs }) {
      signal.throwIfAborted();

      if (closed) {
        throw new InfraError("shutdown_in_progress", "Resource subscription is closed");
      }

      assertArgument(!waiter, "Only one resource change wait is allowed per subscription");
      assertPositiveInteger(timeoutMs, "timeoutMs");
      assertArgument(timeoutMs <= 2_147_483_647, "timeoutMs exceeds the timer limit");

      if (pending) {
        pending = false;
        return;
      }

      return new Promise<void>((resolve, reject) => {
        let settled = false;

        function settle(finish: () => void) {
          if (settled) return;
          settled = true;

          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          waiter = undefined;

          finish();
        }

        function onAbort() {
          current.reject(signal.reason);
        }

        const current: Waiter = {
          resolve: () => settle(resolve),
          reject: (reason) => settle(() => reject(reason)),
        };

        const timer = setTimeout(current.resolve, timeoutMs);

        waiter = current;
        signal.addEventListener("abort", onAbort, { once: true });
      });
    },

    close() {
      if (closed) return;
      closed = true;
      pending = false;

      release();

      waiter?.reject(new InfraError("shutdown_in_progress", "Resource subscription is closed"));
    },
  };
}

export class ResourceChangeHub implements ResourceChangeSource {
  readonly #subscriptions = new Map<string, Set<Subscription>>();
  #closed = false;

  subscribe(target: ResourceChangeTarget): ResourceChangeSubscription {
    if (this.#closed) {
      throw new InfraError("shutdown_in_progress", "Resource change hub is closed");
    }

    const key = targetKey(target);
    const group = this.#subscriptions.get(key) ?? new Set<Subscription>();

    const subscription = createSubscription(() => {
      group.delete(subscription);

      if (group.size === 0) {
        this.#subscriptions.delete(key);
      }
    });

    group.add(subscription);
    this.#subscriptions.set(key, group);

    return subscription;
  }

  notify(target: ResourceChangeTarget): void {
    if (this.#closed) return;

    const group = this.#subscriptions.get(targetKey(target));
    if (!group) return;

    for (const subscription of group) {
      subscription.wake();
    }
  }

  /** Refresh subscriptions after a notification listener reconnects. */
  wakeAll(): void {
    for (const group of this.#subscriptions.values()) {
      for (const subscription of group) {
        subscription.wake();
      }
    }
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;

    for (const group of this.#subscriptions.values()) {
      for (const subscription of group) {
        subscription.close();
      }
    }

    this.#subscriptions.clear();
  }
}
