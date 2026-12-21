import { afterEach, describe, expect, it, vi } from "vitest";
import { getStorageConfig } from "../../src/env/load.js";

const connection = {
  AWS_REGION: "eu-west-3",
  S3_BUCKET: "atlas-dev-files-123456789012",
};

afterEach(() => vi.unstubAllEnvs());

describe("optional S3 storage configuration", () => {
  it("returns undefined without storage settings", () => {
    expect(getStorageConfig({})).toBeUndefined();
  });

  it("keeps storage disabled when only AWS_REGION is present", () => {
    expect(getStorageConfig({ AWS_REGION: "eu-west-3" })).toBeUndefined();
  });

  it("treats undefined storage settings as absent", () => {
    expect(
      getStorageConfig({
        AWS_REGION: "eu-west-3",
        S3_BUCKET: undefined,
        S3_TIMEOUT_MS: undefined,
      }),
    ).toBeUndefined();
  });

  it("loads a complete configuration without a timeout default", () => {
    expect(getStorageConfig(connection)).toEqual(connection);
  });

  it("coerces an explicitly configured timeout", () => {
    expect(getStorageConfig({ ...connection, S3_TIMEOUT_MS: "5000" })).toEqual({
      ...connection,
      S3_TIMEOUT_MS: 5000,
    });
  });

  it("requires a region when a bucket is configured", () => {
    expect(() =>
      getStorageConfig({ S3_BUCKET: connection.S3_BUCKET }),
    ).toThrow("AWS_REGION");
  });

  it("requires a bucket when a timeout is configured", () => {
    expect(() =>
      getStorageConfig({
        AWS_REGION: connection.AWS_REGION,
        S3_TIMEOUT_MS: "5000",
      }),
    ).toThrow("S3_BUCKET");
  });

  it("rejects an explicitly empty bucket", () => {
    expect(() =>
      getStorageConfig({ ...connection, S3_BUCKET: "" }),
    ).toThrow("S3_BUCKET");
  });

  it("reports invalid fields without exposing their values", () => {
    const load = () =>
      getStorageConfig({ ...connection, S3_BUCKET: "INVALID_BUCKET_VALUE" });

    expect(load).toThrow("S3_BUCKET");
    expect(load).not.toThrow("INVALID_BUCKET_VALUE");
  });

  it("reads process.env by default", () => {
    vi.stubEnv("AWS_REGION", connection.AWS_REGION);
    vi.stubEnv("S3_BUCKET", connection.S3_BUCKET);
    vi.stubEnv("S3_TIMEOUT_MS", undefined);

    expect(getStorageConfig()).toEqual(connection);
  });
});