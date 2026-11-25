import { describe, expect, it } from "vitest";
import {
  CreateStorageFileResponseSchema,
  StorageFileDownloadResponseSchema,
  StorageFileListResponseSchema,
  StorageFileResponseSchema,
} from "../../src/storage/responses.js";

const file = {
  id: "00000000-0000-4000-8000-000000000001",
  merchantId: "00000000-0000-4000-8000-000000000002",
  purpose: "document",
  filename: "document.pdf",
  contentType: "application/pdf",
  sizeBytes: 1024,
  status: "pending",
  createdAt: "2030-01-01T00:00:00Z",
  updatedAt: "2030-01-01T00:00:00Z",
};

const upload = {
  url: "https://synthetic-account.r2.cloudflarestorage.com/atlas-private/documents/file-1?X-Amz-Signature=synthetic",
  method: "PUT",
  headers: { "Content-Type": "application/pdf", "If-None-Match": "*" },
  expiresAt: "2030-01-01T00:05:00Z",
};

const download = {
  url: "https://synthetic-account.r2.cloudflarestorage.com/atlas-private/documents/file-1?X-Amz-Signature=synthetic",
  method: "GET",
  headers: {},
  expiresAt: "2030-01-01T00:05:00Z",
};

describe("storage response contracts", () => {
  it("wraps public metadata for get and completion responses", () => {
    expect(StorageFileResponseSchema.parse({ file })).toEqual({ file });
  });

  it("lists files using the existing page envelope", () => {
    expect(StorageFileListResponseSchema.parse({ items: [file], nextCursor: file.id })).toEqual({
      items: [file],
      nextCursor: file.id,
    });
    expect(StorageFileListResponseSchema.parse({ items: [], nextCursor: null })).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("keeps the shared page-size bound", () => {
    expect(
      StorageFileListResponseSchema.safeParse({
        items: Array.from({ length: 101 }, () => file),
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("returns upload instructions separately from durable metadata", () => {
    expect(CreateStorageFileResponseSchema.parse({ file, upload })).toEqual({ file, upload });
  });

  it("preserves voice codec parameters in the required upload header", () => {
    const contentType = "audio/webm;codecs=opus";
    const input = {
      file: { ...file, purpose: "voice", filename: "recording.webm", contentType },
      upload: { ...upload, headers: { ...upload.headers, "Content-Type": contentType } },
    };
    expect(CreateStorageFileResponseSchema.parse(input)).toEqual(input);
  });

  it("returns an authorized GET request for downloads", () => {
    expect(StorageFileDownloadResponseSchema.parse(download)).toEqual(download);
  });

  it.each([
    "http://objects.example.test/file",
    "file:///private/file",
    "javascript:alert(1)",
    "https://user:password@objects.example.test/file",
    "invalid",
  ])("rejects an unsafe transfer URL %s", (url) => {
    expect(
      CreateStorageFileResponseSchema.safeParse({ file, upload: { ...upload, url } }).success,
    ).toBe(false);
    expect(StorageFileDownloadResponseSchema.safeParse({ ...download, url }).success).toBe(false);
  });

  it.each(["GET", "POST", "DELETE"])("rejects the upload method %s", (method) => {
    expect(
      CreateStorageFileResponseSchema.safeParse({ file, upload: { ...upload, method } }).success,
    ).toBe(false);
  });

  it.each(["PUT", "POST", "DELETE"])("rejects the download method %s", (method) => {
    expect(StorageFileDownloadResponseSchema.safeParse({ ...download, method }).success).toBe(
      false,
    );
  });

  it.each([
    {},
    { "Content-Type": "application/pdf" },
    { "Content-Type": "application/pdf", "If-None-Match": "invalid" },
    { "Content-Type": "application/pdf\r\nx-header: injected", "If-None-Match": "*" },
    { ...upload.headers, Authorization: "synthetic-credential" },
  ])("rejects missing or unexpected upload headers %j", (headers) => {
    expect(
      CreateStorageFileResponseSchema.safeParse({ file, upload: { ...upload, headers } }).success,
    ).toBe(false);
  });

  it("does not expose credentials in download instructions", () => {
    expect(
      StorageFileDownloadResponseSchema.safeParse({
        ...download,
        headers: { Authorization: "synthetic-credential" },
      }).success,
    ).toBe(false);
  });

  it.each(["invalid", 1893456300000, new Date("2030-01-01T00:05:00Z")])(
    "requires a serialized expiry rather than %j",
    (expiresAt) => {
      expect(
        CreateStorageFileResponseSchema.safeParse({ file, upload: { ...upload, expiresAt } })
          .success,
      ).toBe(false);
      expect(StorageFileDownloadResponseSchema.safeParse({ ...download, expiresAt }).success).toBe(
        false,
      );
    },
  );

  it.each(["bucket", "objectKey", "downloadUrl"])(
    "keeps internal or temporary data out of stored metadata: %s",
    (field) => {
      const metadata = { ...file, [field]: "synthetic-private-value" };
      expect(StorageFileResponseSchema.safeParse({ file: metadata }).success).toBe(false);
      expect(
        StorageFileListResponseSchema.safeParse({ items: [metadata], nextCursor: null }).success,
      ).toBe(false);
      expect(CreateStorageFileResponseSchema.safeParse({ file: metadata, upload }).success).toBe(
        false,
      );
    },
  );
});
