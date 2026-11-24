import { describe, expect, it } from "vitest";
import { storageEnvSchema } from "../../src/env/storage.js";

const connection = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_BUCKET: "atlas-private-test",
  R2_ACCESS_KEY_ID: "synthetic-access-key",
  R2_SECRET_ACCESS_KEY: "synthetic-secret-key",
};

describe("R2 connection configuration", () => {
  it("preserves a complete connection without choosing the adapter timeout", () => {
    const parsed = storageEnvSchema.parse(connection);
    expect(parsed).toEqual(connection);
    expect(parsed.R2_TIMEOUT_MS).toBeUndefined();
  });

  it("ignores unrelated process environment values", () => {
    expect(storageEnvSchema.parse({ ...connection, OTHER_SETTING: "synthetic-other" })).toEqual(
      connection,
    );
  });

  it.each(Object.keys(connection) as (keyof typeof connection)[])(
    "requires %s in a configured connection",
    (field) => {
      const input: Partial<typeof connection> = { ...connection };
      delete input[field];
      const parsed = storageEnvSchema.safeParse(input);
      expect(parsed.success).toBe(false);
      if (!parsed.success)
        expect(parsed.error.issues.some((issue) => issue.path[0] === field)).toBe(true);
    },
  );

  it.each([
    "",
    "abc",
    "0123456789ABCDEF0123456789ABCDEF",
    "g".repeat(32),
    "a".repeat(33),
    ` ${"a".repeat(32)}`,
  ])("rejects malformed account IDs %j", (value) => {
    expect(storageEnvSchema.safeParse({ ...connection, R2_ACCOUNT_ID: value }).success).toBe(false);
  });

  it.each(["abc", "a".repeat(63), "a1-b2"])("accepts a valid bucket name %j", (value) => {
    expect(storageEnvSchema.parse({ ...connection, R2_BUCKET: value }).R2_BUCKET).toBe(value);
  });

  it.each([
    "",
    "ab",
    "a".repeat(64),
    "Atlas-private",
    "atlas.private",
    "-atlas",
    "atlas-",
    "atlas_private",
    "atlas private",
    "atlas\nprivate",
  ])("rejects invalid bucket names %j", (value) => {
    expect(storageEnvSchema.safeParse({ ...connection, R2_BUCKET: value }).success).toBe(false);
  });

  it.each(["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] as const)(
    "validates %s without trimming credentials",
    (field) => {
      for (const value of [
        "",
        " contains-space",
        "contains space",
        "trailing-space ",
        "contains\nnewline",
        "contains\ttab",
        "contains\u0000null",
        "a".repeat(257),
      ]) {
        expect(storageEnvSchema.safeParse({ ...connection, [field]: value }).success).toBe(false);
      }
      expect(storageEnvSchema.parse({ ...connection, [field]: "a".repeat(256) })[field]).toBe(
        "a".repeat(256),
      );
    },
  );

  it.each(["1", "30000", "120000"])("parses the explicit timeout %s", (value) => {
    expect(storageEnvSchema.parse({ ...connection, R2_TIMEOUT_MS: value }).R2_TIMEOUT_MS).toBe(
      Number(value),
    );
  });

  it.each(["", " ", "0", "-1", "1.5", "120001", "NaN", "Infinity", "not-a-number"])(
    "rejects the invalid timeout %j",
    (value) => {
      expect(storageEnvSchema.safeParse({ ...connection, R2_TIMEOUT_MS: value }).success).toBe(
        false,
      );
    },
  );
});
