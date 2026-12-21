import { hash, type Options, parseOptions, verify } from "@node-rs/argon2";
import { assertInput } from "./errors.js";

/**
 * Password hashing with Argon2id (OWASP-recommended).
 * Output is a self-describing PHC string: "$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>".
 */

// Algorithm.Argon2id / Version.V0x13 — const enums can't be read under isolatedModules.
const ARGON2ID = 2 as NonNullable<Options["algorithm"]>;

export interface PasswordPolicy {
  /** KiB of memory per hash. OWASP minimum: 19456 (19 MiB). */
  memoryCost: number;
  /** Iterations. OWASP minimum with 19 MiB: 2. */
  timeCost: number;
  parallelism: number;
}

export const DEFAULT_PASSWORD_POLICY: Readonly<PasswordPolicy> = Object.freeze({
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});

const MIN_LENGTH = 8;
const MAX_LENGTH = 1024; // bound the work per request

export interface PasswordHasherOptions {
  policy?: Partial<PasswordPolicy>;
  /**
   * Optional pepper (server-side secret, ≥ 32 bytes) mixed into every hash.
   * If you use one, losing it makes every password unverifiable: store it in
   * AWS Secrets Manager and never rotate it without a migration plan.
   */
  pepper?: Uint8Array;
}

export class PasswordHasher {
  readonly #policy: PasswordPolicy;
  readonly #pepper: Uint8Array | undefined;

  constructor(options: PasswordHasherOptions = {}) {
    this.#policy = { ...DEFAULT_PASSWORD_POLICY, ...options.policy };
    const { memoryCost: m, timeCost: t, parallelism: p } = this.#policy;
    assertInput(
      [m, t, p].every((x) => Number.isSafeInteger(x)) && p >= 1 && p <= 16,
      "policy values must be integers (parallelism 1-16)",
    );
    assertInput(
      meetsOwasp(m, t),
      "Argon2id parameters below the OWASP minimum (e.g. m≥19456 with t≥2, or m≥47104 with t≥1)",
    );
    if (options.pepper)
      assertInput(options.pepper.length >= 32, "pepper must be at least 32 bytes");
    this.#pepper = options.pepper;
  }

  async hash(password: string): Promise<string> {
    validatePassword(password);
    return hash(password, this.#options());
  }

  /** Returns false for wrong passwords AND for malformed hashes (never throws on bad input). */
  async verify(storedHash: string, password: string): Promise<boolean> {
    if (typeof password !== "string" || password.length === 0 || password.length > MAX_LENGTH)
      return false;
    if (typeof storedHash !== "string" || !storedHash.startsWith("$argon2")) return false;
    try {
      return await verify(
        storedHash,
        password,
        this.#pepper ? { secret: this.#pepper } : undefined,
      );
    } catch {
      return false;
    }
  }

  /** True if the hash was made with weaker parameters than the current policy: rehash after a successful login. */
  needsRehash(storedHash: string): boolean {
    try {
      const p = parseOptions(storedHash);
      return (
        p.algorithm !== ARGON2ID ||
        p.memoryCost < this.#policy.memoryCost ||
        p.timeCost < this.#policy.timeCost ||
        p.parallelism !== this.#policy.parallelism
      );
    } catch {
      return true;
    }
  }

  #options(): Options {
    const opts: Options = {
      algorithm: ARGON2ID,
      memoryCost: this.#policy.memoryCost,
      timeCost: this.#policy.timeCost,
      parallelism: this.#policy.parallelism,
    };
    if (this.#pepper) opts.secret = this.#pepper;
    return opts;
  }
}

/** OWASP Password Storage Cheat Sheet — equivalent Argon2id (memory KiB, iterations) pairs. */
const OWASP_MINIMUMS: ReadonlyArray<readonly [number, number]> = [
  [47_104, 1],
  [19_456, 2],
  [12_288, 3],
  [9_216, 4],
  [7_168, 5],
];

function meetsOwasp(memoryCost: number, timeCost: number): boolean {
  return OWASP_MINIMUMS.some(([m, t]) => memoryCost >= m && timeCost >= t);
}

function validatePassword(password: string): void {
  assertInput(typeof password === "string", "password must be a string");
  assertInput(password.length >= MIN_LENGTH, `password must be at least ${MIN_LENGTH} characters`);
  assertInput(password.length <= MAX_LENGTH, `password must be at most ${MAX_LENGTH} characters`);
}
