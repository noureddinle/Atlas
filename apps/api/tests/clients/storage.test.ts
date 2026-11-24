import { type StorageConfig, storageEnvSchema } from "@atlas/config";
import type { ObjectStorage } from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfiguredStorage } from "../../src/clients/storage.js";

const connection: StorageConfig = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_BUCKET: "atlas-private-test",
  R2_ACCESS_KEY_ID: "synthetic-factory-access-key",
  R2_SECRET_ACCESS_KEY: "synthetic-factory-secret-key",
};

const clients: ObjectStorage[] = [];

function configured(config?: StorageConfig) {
  const storage = createConfiguredStorage(config);
  if (storage) clients.push(storage);
  return storage;
}

beforeEach(() => {
  for (const field of Object.keys(storageEnvSchema.shape)) vi.stubEnv(field, undefined);
});

afterEach(() => {
  for (const storage of clients.splice(0)) storage.close();
  vi.unstubAllEnvs();
});

describe("configured API object storage", () => {
  it("leaves storage unavailable when all R2 settings are absent", () => {
    expect(configured()).toBeUndefined();
  });

  it("creates usable storage from explicit config independently of process.env", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "invalid-global-setting");
    const storage = configured(connection);
    if (!storage) throw new Error("Expected configured storage");
    const signed = await storage.signDownload({
      key: "documents/merchant-1/file-1.pdf",
      expiresInSeconds: 60,
    });
    const url = new URL(signed.url);
    expect(signed.method).toBe("GET");
    expect(url.hostname).toBe(`${connection.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
    expect(url.pathname).toBe(`/${connection.R2_BUCKET}/documents/merchant-1/file-1.pdf`);
    expect(url.searchParams.get("X-Amz-Credential")?.split("/")[0]).toBe(
      connection.R2_ACCESS_KEY_ID,
    );
    expect(signed.url).not.toContain(connection.R2_SECRET_ACCESS_KEY);
  });

  it("loads validated environment settings by default", async () => {
    for (const [field, value] of Object.entries(connection)) vi.stubEnv(field, String(value));
    vi.stubEnv("R2_TIMEOUT_MS", "5000");
    const storage = configured();
    if (!storage) throw new Error("Expected configured storage");
    const signed = await storage.signUpload({
      key: "voice/merchant-1/file-1.webm",
      contentType: "audio/webm;codecs=opus",
      expiresInSeconds: 60,
    });
    const url = new URL(signed.url);
    expect(url.hostname).toBe(`${connection.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
    expect(url.pathname).toBe(`/${connection.R2_BUCKET}/voice/merchant-1/file-1.webm`);
    expect(signed).toMatchObject({
      method: "PUT",
      headers: { "Content-Type": "audio/webm;codecs=opus" },
    });
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("content-type");
  });

  it("rejects partial configuration instead of silently disabling storage", () => {
    vi.stubEnv("R2_SECRET_ACCESS_KEY", connection.R2_SECRET_ACCESS_KEY);
    expect(() => configured()).toThrow("Invalid storage environment");
    expect(() => configured()).not.toThrow(connection.R2_SECRET_ACCESS_KEY);
  });

  it("preserves adapter validation failures for explicit settings", () => {
    expect(() => configured({ ...connection, R2_BUCKET: "INVALID" })).toThrowError(
      expect.objectContaining({ code: "invalid_argument" }),
    );
  });

  it.each([0, 120_001])(
    "passes an explicit timeout through to adapter validation: %s",
    (timeout) => {
      expect(() => configured({ ...connection, R2_TIMEOUT_MS: timeout })).toThrowError(
        expect.objectContaining({ code: "invalid_argument" }),
      );
    },
  );
});
