import { createHmac } from "node:crypto";
import { decodeKey, toBase64Url } from "./encoding.js";
import { assertInput, CryptoError } from "./errors.js";
import { deriveKey } from "./hmac.js";

/**
 * Blind index: a keyed, deterministic fingerprint of a sensitive value,
 * stored next to its encrypted form. It lets you look up or enforce
 * uniqueness ("is this RIB already linked?") without decrypting anything.
 *
 * Each context gets its own derived key, so the same value produces
 * unrelated indexes in different columns.
 */

const CONTEXT_RE = /^[a-z][a-z0-9_:-]{0,63}$/;

export type Normalizer = (value: string) => string;

export const normalizers = {
  /** Keep digits only (RIBs, ICE, CIN numbers without letters): "007 780 00012…" → "00778000012…". */
  digits: (v: string): string => v.replace(/\D+/g, ""),
  /** Trim and lowercase. */
  email: (v: string): string => v.trim().toLowerCase(),
  /**
   * Moroccan phone numbers to E.164. Every way of writing the same number gives
   * the same result ("06 12 34 56 78", "612345678", "+212 0612345678",
   * "00212612345678" → "+212612345678"). Anything that is not a Moroccan
   * mobile/landline number (+212 then 5/6/7 and 8 digits) THROWS, so a
   * reformatted number can never slip past a uniqueness check or blocklist.
   */
  phoneMA: (v: string): string => {
    let d = v.replace(/\D+/g, "");
    if (d.startsWith("00212")) d = d.slice(5);
    else if (d.startsWith("212") && d.length >= 12) d = d.slice(3);
    if (d.startsWith("0")) d = d.slice(1);
    if (!/^[5-7]\d{8}$/.test(d)) {
      throw new CryptoError("INVALID_INPUT", "not a valid Moroccan phone number");
    }
    return `+212${d}`;
  },
  /** Trim, collapse spaces, uppercase. */
  name: (v: string): string => v.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase(),
} satisfies Record<string, Normalizer>;

export interface BlindIndexerOptions {
  /** 32-byte master key (Buffer or base64). Keep it separate from encryption keys. */
  key: Buffer | string;
  /** Version tag in the output, change it only with a planned re-index. */
  version?: string;
}

export class BlindIndexer {
  readonly #master: Buffer;
  readonly #version: string;
  readonly #keys = new Map<string, Buffer>();

  constructor(options: BlindIndexerOptions) {
    this.#master =
      typeof options.key === "string"
        ? decodeKey(options.key, 32, "blind index key")
        : Buffer.from(options.key);
    assertInput(this.#master.length === 32, "blind index key must be 32 bytes");
    this.#version = options.version ?? "bi1";
    assertInput(
      /^[a-z0-9]{1,8}$/.test(this.#version),
      "version must be 1-8 lowercase letters/digits",
    );
  }

  /**
   * Returns e.g. "bi1_Qm9...". Deterministic for (key, context, normalized value).
   * Always pass the same normalizer for a given column.
   */
  index(value: string, context: string, normalize: Normalizer = (v) => v): string {
    assertInput(typeof value === "string", "value must be a string");
    assertInput(
      typeof context === "string" && CONTEXT_RE.test(context),
      "context must match /^[a-z][a-z0-9_:-]{0,63}$/",
    );
    const normalized = normalize(value);
    assertInput(normalized.length > 0, "value is empty after normalization");
    const mac = createHmac("sha256", this.#keyFor(context)).update(normalized, "utf8").digest();
    return `${this.#version}_${toBase64Url(mac)}`;
  }

  #keyFor(context: string): Buffer {
    let k = this.#keys.get(context);
    if (!k) {
      k = deriveKey(this.#master, `blind-index:${this.#version}:${context}`);
      this.#keys.set(context, k);
    }
    return k;
  }
}
