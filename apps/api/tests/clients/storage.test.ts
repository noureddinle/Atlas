import { type StorageConfig, storageEnvSchema } from "@atlas/config";
import type { ObjectStorage } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredStorage } from "../../src/clients/storage.js";

const connection: StorageConfig = {
  AWS_REGION: "eu-west-3",
  S3_BUCKET: "atlas-private-test",
};

const origin = `https://${connection.S3_BUCKET}.s3.${connection.AWS_REGION}.amazonaws.com`;
const accessKeyId = "synthetic-factory-access-key";
const secretAccessKey = "synthetic-factory-secret-key";
const sessionToken = "synthetic-factory-session-token";
const clients: ObjectStorage[] = [];

function configured(config?: StorageConfig) {
  const storage = createConfiguredStorage(config);
  if (storage) clients.push(storage);
  return storage;
}

beforeEach(() => {
  for (const field of Object.keys(storageEnvSchema.shape)) vi.stubEnv(field, undefined);
  // Exercise the SDK's credential chain and URL signing without calling AWS.
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_IGNORE_CONFIGURED_ENDPOINT_URLS", "true");
  vi.stubEnv("AWS_ACCESS_KEY_ID", accessKeyId);
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", secretAccessKey);
  vi.stubEnv("AWS_SESSION_TOKEN", sessionToken);
});

afterEach(() => {
  for (const storage of clients.splice(0)) storage.close();
  vi.unstubAllEnvs();
});

describe("configured API object storage", () => {
  it("leaves storage unavailable when all S3 settings are absent", () => {
    expect(configured()).toBeUndefined();
  });

  it("leaves storage disabled when other AWS services provide a region", () => {
    vi.stubEnv("AWS_REGION", connection.AWS_REGION);
    expect(configured()).toBeUndefined();
  });

  it("uses the explicitly configured region and bucket for downloads", async () => {
    vi.stubEnv("AWS_REGION", "us-east-2");
    vi.stubEnv("S3_BUCKET", "another-bucket");
    const storage = configured(connection);
    if (!storage) throw new Error("Expected configured storage");
    const signed = await storage.signDownload({
      key: "documents/merchant-1/file-1.pdf",
      expiresInSeconds: 60,
    });
    const url = new URL(signed.url);
    expect(signed.method).toBe("GET");
    expect(url.origin).toBe(origin);
    expect(url.pathname).toBe("/documents/merchant-1/file-1.pdf");
    expect(url.searchParams.get("X-Amz-Credential")?.split("/")[0]).toBe(accessKeyId);
    expect(url.searchParams.get("X-Amz-Security-Token")).toBe(sessionToken);
    expect(signed.url).not.toContain(secretAccessKey);
  });

  it("loads validated environment settings by default", async () => {
    for (const [field, value] of Object.entries(connection)) vi.stubEnv(field, String(value));
    vi.stubEnv("S3_TIMEOUT_MS", "5000");
    const storage = configured();
    if (!storage) throw new Error("Expected configured storage");
    const signed = await storage.signUpload({
      key: "voice/merchant-1/file-1.webm",
      contentType: "audio/webm;codecs=opus",
      expiresInSeconds: 60,
    });
    const url = new URL(signed.url);
    expect(url.origin).toBe(origin);
    expect(url.pathname).toBe("/voice/merchant-1/file-1.webm");
    expect(url.searchParams.get("X-Amz-Security-Token")).toBe(sessionToken);
    expect(signed).toMatchObject({
      method: "PUT",
      headers: { "Content-Type": "audio/webm;codecs=opus", "If-None-Match": "*" },
    });
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("content-type");
  });

  it("requires a region when a bucket is configured", () => {
    vi.stubEnv("S3_BUCKET", connection.S3_BUCKET);
    expect(() => configured()).toThrow("AWS_REGION");
    expect(() => configured()).not.toThrow(secretAccessKey);
  });

  it("preserves adapter validation failures for explicit settings", () => {
    expect(() => configured({ ...connection, S3_BUCKET: "INVALID" })).toThrowError(
      expect.objectContaining({ code: "invalid_argument" }),
    );
  });

  it.each([0, 120_001])(
    "passes an explicit timeout through to adapter validation: %s",
    (timeout) => {
      expect(() => configured({ ...connection, S3_TIMEOUT_MS: timeout })).toThrowError(
        expect.objectContaining({ code: "invalid_argument" }),
      );
    },
  );
});
