import { assertArgument, assertPositiveInteger, InfraError } from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";
import { type Codec, jsonCodec } from "./codec.js";
import type { CacheStore } from "./store.js";

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,199}$/;
const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export interface CacheOptions {
  store: CacheStore;
  /** Prefix for every key of this cache, e.g. `merchant-settings`. Lowercase, digits, `-`, `_`. */
  namespace: string;
  defaultTtlMs: number;
  /**
   * Spread expiries by up to this fraction of the TTL so entries written
   * together do not all expire, and reload, in the same second.
   * @default 0.1
   */
  ttlJitter?: number;
  codec?: Codec;
  logger?: Logger;
  random?: () => number;
}

export interface LoadOptions {
  ttlMs?: number;
  /**
   * Also cache a `null` result (negative caching), e.g. "no such payment link",
   * so repeated lookups for a missing slug do not all reach the database.
   * Keep the TTL short. @default false
   */
  cacheNull?: boolean;
  nullTtlMs?: number;
}

type Envelope = { v: unknown };

/**
 * A typed cache over a `CacheStore`.
 *
 * Fails open: a store error is logged and treated as a miss (or a skipped
 * write), never thrown, so Redis trouble slows requests down instead of
 * failing them. The database stays the source of truth; never read money,
 * balances or permissions from here when making a decision that moves money.
 */
export class Cache {
  readonly #store: CacheStore;
  readonly #namespace: string;
  readonly #defaultTtlMs: number;
  readonly #ttlJitter: number;
  readonly #codec: Codec;
  readonly #logger: Logger;
  readonly #random: () => number;
  readonly #inflight = new Map<string, Promise<unknown>>();

  constructor(options: CacheOptions) {
    assertArgument(
      NAMESPACE_PATTERN.test(options.namespace),
      `Invalid cache namespace "${options.namespace}"`,
    );
    assertPositiveInteger(options.defaultTtlMs, "defaultTtlMs");
    const jitter = options.ttlJitter ?? 0.1;
    assertArgument(jitter >= 0 && jitter < 1, "ttlJitter must be in [0, 1)");
    this.#store = options.store;
    this.#namespace = options.namespace;
    this.#defaultTtlMs = options.defaultTtlMs;
    this.#ttlJitter = jitter;
    this.#codec = options.codec ?? jsonCodec;
    this.#logger = childLogger(options.logger ?? noopLogger, {
      cache: options.namespace,
      store: options.store.kind,
    });
    this.#random = options.random ?? Math.random;
  }

  /** `undefined` on a miss. A cached `null` comes back as `null`. */
  async get<T>(key: string): Promise<T | undefined> {
    const fullKey = this.#key(key);
    let text: string | null;
    try {
      text = await this.#store.get(fullKey);
    } catch (error) {
      this.#logger.warn(
        { op: "get", ...errorFields(error) },
        "cache read failed, treating as miss",
      );
      return undefined;
    }
    if (text === null) {
      return undefined;
    }
    try {
      const envelope = this.#codec.decode(text) as Envelope;
      if (envelope === null || typeof envelope !== "object" || !("v" in envelope)) {
        throw new InfraError("codec_error", "Cached entry has no value");
      }
      return envelope.v as T;
    } catch (error) {
      // A corrupt or old-format entry: drop it so the next read reloads.
      this.#logger.warn(
        { op: "decode", ...errorFields(error) },
        "cache entry unreadable, deleting",
      );
      await this.#safeDelete([fullKey]);
      return undefined;
    }
  }

  /** `undefined` cannot be cached; use `null` to cache absence. */
  async set<T>(key: string, value: T, ttlMs?: number): Promise<void> {
    assertArgument(value !== undefined, "Cannot cache undefined");
    const fullKey = this.#key(key);
    const ttl = this.#ttl(ttlMs ?? this.#defaultTtlMs);
    const text = this.#codec.encode({ v: value } satisfies Envelope);
    try {
      await this.#store.set(fullKey, text, ttl);
    } catch (error) {
      this.#logger.warn({ op: "set", ...errorFields(error) }, "cache write failed, skipping");
    }
  }

  async delete(...keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    await this.#safeDelete(keys.map((key) => this.#key(key)));
  }

  /**
   * Returns the cached value or loads, caches and returns it. Concurrent calls
   * for the same key in this process share one load (no stampede after an
   * expiry). Loader errors are not cached and reach the caller.
   */
  async getOrLoad<T>(key: string, loader: () => Promise<T>, options: LoadOptions = {}): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }
    const fullKey = this.#key(key);
    const pending = this.#inflight.get(fullKey);
    if (pending) {
      return pending as Promise<T>;
    }
    const load = (async () => {
      const value = await loader();
      if (value === null) {
        if (options.cacheNull) {
          await this.set(
            key,
            null,
            options.nullTtlMs ?? Math.min(30_000, options.ttlMs ?? this.#defaultTtlMs),
          );
        }
      } else if (value !== undefined) {
        await this.set(key, value, options.ttlMs);
      }
      return value;
    })().finally(() => {
      this.#inflight.delete(fullKey);
    });
    this.#inflight.set(fullKey, load);
    return load;
  }

  #key(key: string): string {
    assertArgument(KEY_PATTERN.test(key), "Invalid cache key");
    return `${this.#namespace}:${key}`;
  }

  #ttl(ttlMs: number): number {
    assertPositiveInteger(ttlMs, "ttlMs");
    if (this.#ttlJitter === 0) {
      return ttlMs;
    }
    // Only shorten, never lengthen: a TTL is a promise about maximum staleness.
    return Math.max(1, Math.floor(ttlMs * (1 - this.#random() * this.#ttlJitter)));
  }

  async #safeDelete(fullKeys: string[]): Promise<void> {
    try {
      await this.#store.delete(fullKeys);
    } catch (error) {
      this.#logger.warn(
        { op: "delete", count: fullKeys.length, ...errorFields(error) },
        "cache delete failed",
      );
    }
  }
}
