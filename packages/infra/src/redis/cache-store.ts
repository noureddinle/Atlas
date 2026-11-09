import type { Redis } from "ioredis";
import type { CacheStore } from "../cache/store.js";
import { assertPositiveInteger } from "../shared/errors.js";

/**
 * Shared cache across instances. Values are plain strings in Redis: do not
 * cache secrets, tokens or personal data unless the caller encrypts them first
 * (the crypto package's `FieldEncryptor`). Memorystore is inside your VPC, but
 * anyone with access to it reads keys and values in clear.
 */
export class RedisCacheStore implements CacheStore {
  readonly kind = "redis";
  readonly #client: Redis;

  constructor(client: Redis) {
    this.#client = client;
  }

  async get(key: string): Promise<string | null> {
    return this.#client.get(key);
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    assertPositiveInteger(ttlMs, "ttlMs");
    await this.#client.set(key, value, "PX", ttlMs);
  }

  async delete(keys: readonly string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }
    return this.#client.del(...keys);
  }
}
