import { assertPositiveInteger } from "../shared/errors.js";
import { type Clock, systemClock } from "../shared/time.js";

/**
 * A key/value backend with TTLs. Keys arrive fully qualified (namespace
 * included); values are already encoded. Implementations: `MemoryCacheStore`
 * here, `RedisCacheStore` in `cache/redis.ts`. Import both from `@atlas/infra`.
 */
export interface CacheStore {
  readonly kind: string;
  get(key: string): Promise<string | null>;
  /** `ttlMs` is always a positive integer; stores must not keep entries forever. */
  set(key: string, value: string, ttlMs: number): Promise<void>;
  /** Returns how many keys existed. */
  delete(keys: readonly string[]): Promise<number>;
}

export interface MemoryCacheStoreOptions {
  /** Least recently used entries are evicted beyond this. @default 10000 */
  maxEntries?: number;
  clock?: Clock;
}

/**
 * Per-process LRU with TTLs. Right for one instance, tests and the demo. With
 * several Cloud Run instances each has its own copy, so a `delete` on one does
 * not reach the others: keep TTLs short for anything that changes.
 */
export class MemoryCacheStore implements CacheStore {
  readonly kind = "memory";
  readonly #entries = new Map<string, { value: string; expiresAt: number }>();
  readonly #maxEntries: number;
  readonly #clock: Clock;

  constructor(options: MemoryCacheStoreOptions = {}) {
    this.#maxEntries = options.maxEntries ?? 10_000;
    assertPositiveInteger(this.#maxEntries, "maxEntries");
    this.#clock = options.clock ?? systemClock;
  }

  get size(): number {
    return this.#entries.size;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.#entries.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt <= this.#clock.now()) {
      this.#entries.delete(key);
      return null;
    }
    // Re-insert to mark as most recently used (Map keeps insertion order).
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry.value;
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    assertPositiveInteger(ttlMs, "ttlMs");
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt: this.#clock.now() + ttlMs });
    while (this.#entries.size > this.#maxEntries) {
      const oldest = this.#entries.keys().next().value as string;
      this.#entries.delete(oldest);
    }
  }

  async delete(keys: readonly string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.#entries.delete(key)) {
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.#entries.clear();
  }
}
