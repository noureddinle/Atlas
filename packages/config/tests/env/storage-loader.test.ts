import { afterEach, describe, expect, it, vi } from "vitest";
import { getStorageConfig } from "../../src/env/load.js";
import { storageEnvSchema } from "../../src/env/storage.js";

const connection = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_BUCKET: "atlas-private-test",
  R2_ACCESS_KEY_ID: "synthetic-access-key",
  R2_SECRET_ACCESS_KEY: "synthetic-secret-key",
};

afterEach(() => vi.unstubAllEnvs());

describe("optional storage configuration loader", () => {
  it("returns undefined when no storage settings are present", () => {
    expect(getStorageConfig({})).toBeUndefined();
  });

  it("treats explicitly undefined settings as absent", () => {
    const env: NodeJS.ProcessEnv = {};
    for (const field of Object.keys(storageEnvSchema.shape)) env[field] = undefined;
    expect(getStorageConfig(env)).toBeUndefined();
  });

  it("does not require R2 for unrelated runtime configuration", () => {
    expect(getStorageConfig({ NODE_ENV: "production", LOG_LEVEL: "silent" })).toBeUndefined();
  });

  it("loads a complete connection without adding a timeout default", () => {
    expect(getStorageConfig(connection)).toEqual(connection);
  });

  it("coerces an explicitly configured timeout", () => {
    expect(getStorageConfig({ ...connection, R2_TIMEOUT_MS: "5000" })).toEqual({
      ...connection,
      R2_TIMEOUT_MS: 5000,
    });
  });

  it.each(Object.keys(connection) as (keyof typeof connection)[])(
    "rejects a connection missing %s",
    (field) => {
      const env: NodeJS.ProcessEnv = { ...connection };
      delete env[field];
      expect(() => getStorageConfig(env)).toThrow(field);
    },
  );

  it.each(Object.keys(storageEnvSchema.shape))(
    "requires a complete connection when only %s is supplied",
    (field) => {
      const env: NodeJS.ProcessEnv = { ...connection, R2_TIMEOUT_MS: "5000" };
      expect(() => getStorageConfig({ [field]: env[field] })).toThrow(
        "Invalid storage environment",
      );
    },
  );

  it("rejects empty values instead of silently disabling storage", () => {
    const env = Object.fromEntries(Object.keys(storageEnvSchema.shape).map((field) => [field, ""]));
    expect(() => getStorageConfig(env)).toThrow("Invalid storage environment");
  });

  it("reports the invalid field without including the secret", () => {
    const secret = "do-not-log-this-storage-secret\n";
    const load = () => getStorageConfig({ ...connection, R2_SECRET_ACCESS_KEY: secret });
    expect(load).toThrow("R2_SECRET_ACCESS_KEY");
    expect(load).not.toThrow("do-not-log-this-storage-secret");
  });

  it("reads process.env by default", () => {
    for (const [field, value] of Object.entries(connection)) vi.stubEnv(field, value);
    vi.stubEnv("R2_TIMEOUT_MS", undefined);
    expect(getStorageConfig()).toEqual(connection);
  });
});
