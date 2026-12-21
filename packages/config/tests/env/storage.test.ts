import { describe, expect, it } from "vitest";
import { storageEnvSchema } from "../../src/env/storage.js";

const connection = {
  AWS_REGION: "eu-west-3",
  S3_BUCKET: "atlas-dev-files-123456789012",
};

describe("S3 storage configuration", () => {
  it("accepts a complete configuration without a timeout", () => {
    expect(storageEnvSchema.parse(connection)).toEqual(connection);
  });

  it("ignores unrelated environment variables", () => {
    expect(
      storageEnvSchema.parse({ ...connection, OTHER_SETTING: "ignored" }),
    ).toEqual(connection);
  });

  it.each(["AWS_REGION", "S3_BUCKET"])("requires %s", (field) => {
    const result = storageEnvSchema.safeParse({
      ...connection,
      [field]: undefined,
    });

    expect(result.success).toBe(false);
  });

  it.each(["", "europe", "EU-WEST-3", "eu-west-3a"])(
    "rejects invalid region %j",
    (region) => {
      expect(
        storageEnvSchema.safeParse({ ...connection, AWS_REGION: region }).success,
      ).toBe(false);
    },
  );

  it.each(["abc", "a".repeat(63), "atlas-dev-files"])(
    "accepts valid bucket name %j",
    (bucket) => {
      expect(
        storageEnvSchema.parse({ ...connection, S3_BUCKET: bucket }).S3_BUCKET,
      ).toBe(bucket);
    },
  );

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
  ])("rejects invalid bucket name %j", (bucket) => {
    expect(
      storageEnvSchema.safeParse({ ...connection, S3_BUCKET: bucket }).success,
    ).toBe(false);
  });

  it.each(["1", "30000", "120000"])("parses timeout %s", (timeout) => {
    const config = storageEnvSchema.parse({
      ...connection,
      S3_TIMEOUT_MS: timeout,
    });

    expect(config.S3_TIMEOUT_MS).toBe(Number(timeout));
  });

  it.each(["", " ", "0", "-1", "1.5", "120001", "NaN", "Infinity"])(
    "rejects invalid timeout %j",
    (timeout) => {
      expect(
        storageEnvSchema.safeParse({
          ...connection,
          S3_TIMEOUT_MS: timeout,
        }).success,
      ).toBe(false);
    },
  );
});