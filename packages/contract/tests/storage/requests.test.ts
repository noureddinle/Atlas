import { describe, expect, it } from "vitest";
import {
  CreateStorageFileBodySchema,
  ListStorageFilesQuerySchema,
  StorageFileParamsSchema,
} from "../../src/storage/requests.js";

const merchantId = "00000000-0000-4000-8000-000000000001";
const fileId = "00000000-0000-4000-8000-000000000002";
const document = {
  purpose: "document" as const,
  filename: "document.pdf",
  contentType: "application/pdf",
  sizeBytes: 1024,
};

describe("storage request contracts", () => {
  it("accepts document upload metadata", () => {
    expect(CreateStorageFileBodySchema.parse(document)).toEqual(document);
  });

  it("preserves voice metadata and codec parameters", () => {
    const voice = {
      purpose: "voice",
      filename: "recording.webm",
      contentType: "audio/webm;codecs=opus",
      sizeBytes: 4096,
    };
    expect(CreateStorageFileBodySchema.parse(voice)).toEqual(voice);
  });

  it("reserves the invoice purpose for the server's invoice workflow", () => {
    expect(CreateStorageFileBodySchema.safeParse({ ...document, purpose: "invoice" }).success).toBe(
      false,
    );
  });

  it("requires an explicit upload purpose", () => {
    const { purpose: _purpose, ...input } = document;
    expect(CreateStorageFileBodySchema.safeParse(input).success).toBe(false);
  });

  it.each(["id", "merchantId", "status", "key", "objectKey", "bucket", "url", "createdAt"])(
    "rejects client-controlled server metadata %s",
    (field) => {
      expect(
        CreateStorageFileBodySchema.safeParse({ ...document, [field]: "synthetic-untrusted-value" })
          .success,
      ).toBe(false);
    },
  );

  it("keeps declared byte sizes numeric", () => {
    expect(CreateStorageFileBodySchema.safeParse({ ...document, sizeBytes: "1024" }).success).toBe(
      false,
    );
  });

  it("requires both merchant and file identifiers for file routes", () => {
    expect(StorageFileParamsSchema.parse({ merchantId, fileId })).toEqual({ merchantId, fileId });
  });

  it.each([
    { merchantId },
    { fileId },
    { merchantId, fileId: "../private-file" },
    { merchantId: "invalid", fileId },
    { merchantId, fileId, bucket: "other-bucket" },
  ])("rejects malformed route scope %j", (input) => {
    expect(StorageFileParamsSchema.safeParse(input).success).toBe(false);
  });

  it("accepts an unfiltered first page", () => {
    expect(ListStorageFilesQuerySchema.parse({})).toEqual({});
  });

  it("preserves pagination strings and permits filters over server-generated files", () => {
    const query = { limit: "100", cursor: fileId, purpose: "invoice", status: "ready" };
    expect(ListStorageFilesQuerySchema.parse(query)).toEqual(query);
  });

  it.each([
    { limit: "0" },
    { limit: "101" },
    { limit: "1.5" },
    { limit: 10 },
    { cursor: "invalid-cursor" },
    { purpose: "arbitrary" },
    { status: "public" },
    { bucket: "other-bucket" },
  ])("rejects an invalid list query %j", (query) => {
    expect(ListStorageFilesQuerySchema.safeParse(query).success).toBe(false);
  });
});
