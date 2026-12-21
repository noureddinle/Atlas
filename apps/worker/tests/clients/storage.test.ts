import { createS3Storage } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredStorage } from "../../src/clients/storage.js";

vi.mock("@atlas/infra", async (original) => {
  const actual = await original<typeof import("@atlas/infra")>();
  return { ...actual, createS3Storage: vi.fn(actual.createS3Storage) };
});

beforeEach(() => {
  vi.stubEnv("AWS_REGION", "eu-west-3");
  vi.stubEnv("S3_BUCKET", undefined);
  vi.stubEnv("S3_TIMEOUT_MS", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("configured worker object storage", () => {
  it("does not create storage for an AWS region alone", () => {
    expect(createConfiguredStorage()).toBeUndefined();
    expect(createS3Storage).not.toHaveBeenCalled();
  });

  it("rejects partial storage settings before creating a client", () => {
    vi.stubEnv("S3_TIMEOUT_MS", "5000");
    expect(() => createConfiguredStorage()).toThrow("S3_BUCKET");
    expect(createS3Storage).not.toHaveBeenCalled();
  });

  it("forwards the validated bucket, region and timeout to S3", () => {
    vi.stubEnv("S3_BUCKET", "atlas-private-test");
    vi.stubEnv("S3_TIMEOUT_MS", "5000");
    const storage = createConfiguredStorage();
    try {
      expect(storage).toBeDefined();
      expect(createS3Storage).toHaveBeenCalledExactlyOnceWith({
        region: "eu-west-3",
        bucket: "atlas-private-test",
        timeoutMs: 5000,
      });
    } finally {
      storage?.close();
    }
  });
});
