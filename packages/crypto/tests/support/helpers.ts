import { randomBytes } from "node:crypto";
import type { KeyProvider, WrappedKey } from "../../src/index.js";
import { LocalKeyProvider } from "../../src/index.js";

export const KEY_A = randomBytes(32).toString("base64");
export const KEY_B = randomBytes(32).toString("base64");

export function localProvider(current: "a" | "b" = "a"): LocalKeyProvider {
  return new LocalKeyProvider({ keys: { a: KEY_A, b: KEY_B }, currentKeyId: current });
}

/** Wraps a provider and counts calls, to test DEK caching. */
export class CountingProvider implements KeyProvider {
  readonly name = "counting";
  wraps = 0;
  unwraps = 0;
  constructor(private readonly inner: KeyProvider) {}
  currentKeyId(): string {
    return this.inner.currentKeyId();
  }
  async wrapDataKey(dek: Buffer, context: string): Promise<WrappedKey> {
    this.wraps++;
    return this.inner.wrapDataKey(dek, context);
  }
  async unwrapDataKey(keyId: string, wrapped: Buffer, context: string): Promise<Buffer> {
    this.unwraps++;
    return this.inner.unwrapDataKey(keyId, wrapped, context);
  }
}

/** Flip one character in a base64url segment of a ciphertext. */
export function tamperSegment(ciphertext: string, index: number): string {
  const parts = ciphertext.split(".");
  const seg = parts[index] as string;
  const pos = Math.floor(seg.length / 2);
  const ch = seg[pos] === "A" ? "B" : "A";
  parts[index] = seg.slice(0, pos) + ch + seg.slice(pos + 1);
  return parts.join(".");
}
