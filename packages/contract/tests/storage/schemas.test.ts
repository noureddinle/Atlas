import { describe, expect, it } from "vitest";
import { StorageFileSchema } from "../../src/storage/schemas.js";

const file = {
  id: "00000000-0000-4000-8000-000000000001",
  merchantId: "00000000-0000-4000-8000-000000000002",
  purpose: "document" as const,
  filename: "facture.pdf",
  contentType: "application/pdf",
  sizeBytes: 1024,
  status: "pending" as const,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
};

describe("public storage file metadata", () => {
  it.each([
    ["voice", "recording.webm", "audio/webm;codecs=opus"],
    ["invoice", "invoice.pdf", "application/pdf"],
    ["document", "document.pdf", "application/pdf"],
  ])("represents a %s file without provider details", (purpose, filename, contentType) => {
    const input = { ...file, purpose, filename, contentType };
    expect(StorageFileSchema.parse(input)).toEqual(input);
  });

  it.each(["bucket", "key", "objectKey", "url", "downloadUrl"])(
    "rejects the internal or temporary field %s",
    (field) => {
      expect(
        StorageFileSchema.safeParse({ ...file, [field]: "synthetic-private-value" }).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    " ",
    " document.pdf",
    "document.pdf ",
    "documents/file.pdf",
    "documents\\file.pdf",
    "document\n.pdf",
    "document\u0000.pdf",
    "a".repeat(256),
  ])("rejects an unsafe filename %j", (filename) => {
    expect(StorageFileSchema.safeParse({ ...file, filename }).success).toBe(false);
  });

  it.each(["facture été.pdf", "وثيقة.pdf"])("preserves the display filename %s", (filename) => {
    expect(StorageFileSchema.parse({ ...file, filename }).filename).toBe(filename);
  });

  it.each([
    "application/pdf",
    "audio/webm;codecs=opus",
    'audio/ogg; codecs="opus,vorbis"',
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ])("accepts the concrete content type %s", (contentType) => {
    expect(StorageFileSchema.parse({ ...file, contentType }).contentType).toBe(contentType);
  });

  it.each([
    "",
    "pdf",
    "application/",
    "application/*",
    " application/pdf",
    "application/pdf ",
    "application/pdf\r\nx-header: injected",
    `application/${"a".repeat(256)}`,
  ])("rejects malformed content type %j", (contentType) => {
    expect(StorageFileSchema.safeParse({ ...file, contentType }).success).toBe(false);
  });

  it.each([-1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid file size %s",
    (sizeBytes) => {
      expect(StorageFileSchema.safeParse({ ...file, sizeBytes }).success).toBe(false);
    },
  );

  it("rejects unsupported file purposes", () => {
    expect(StorageFileSchema.safeParse({ ...file, purpose: "arbitrary" }).success).toBe(false);
  });

  it("rejects unsupported upload states", () => {
    expect(StorageFileSchema.safeParse({ ...file, status: "public" }).success).toBe(false);
  });
});
