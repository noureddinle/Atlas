import { Readable } from "node:stream";
import type { S3ClientConfig } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createS3Storage,
  type ObjectStorage,
  type S3StorageOptions,
} from "../../src/storage/index.js";

const harness = vi.hoisted(() => ({
  credentials: {
    accessKeyId: "synthetic-access-key",
    secretAccessKey: "synthetic-secret-key",
    sessionToken: "synthetic-session-token",
  },
  handle: vi.fn(),
  destroy: vi.fn(),
  configs: [] as S3ClientConfig[],
}));

// Keep SDK serialization and signing real without consulting local credentials or sending HTTP.
vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
  return {
    ...actual,
    S3Client: class extends actual.S3Client {
      constructor(config: S3ClientConfig) {
        harness.configs.push(config);
        super({
          ...config,
          credentials: harness.credentials,
          ignoreConfiguredEndpointUrls: true,
          requestHandler: { handle: harness.handle },
        });
      }
      override destroy() {
        harness.destroy();
        super.destroy();
      }
    },
  };
});

const options: S3StorageOptions = {
  region: "eu-west-3",
  bucket: "atlas-private-test",
};
const hostname = `${options.bucket}.s3.${options.region}.amazonaws.com`;
const key = "documents/merchant-1/file-1.pdf";
const etag = '"synthetic-etag"';
const stores: ObjectStorage[] = [];

function create(overrides: Partial<S3StorageOptions> = {}) {
  const storage = createS3Storage({ ...options, ...overrides });
  stores.push(storage);
  return storage;
}

function response(
  statusCode = 200,
  headers: Record<string, string> = {},
  contents: string | Readable = "",
) {
  const body = typeof contents === "string" ? Readable.from([Buffer.from(contents)]) : contents;
  harness.handle.mockResolvedValueOnce({
    response: { statusCode, headers, body },
  });
  return body;
}

function errorResponse(statusCode: number, code: string) {
  response(
    statusCode,
    { "content-type": "application/xml" },
    `<Error><Code>${code}</Code><Message>Synthetic failure</Message></Error>`,
  );
}

function request(index = 0) {
  return harness.handle.mock.calls[index]?.[0] as {
    method: string;
    hostname: string;
    path: string;
    headers: Record<string, string>;
    body?: Uint8Array;
  };
}

async function read(body: AsyncIterable<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

beforeEach(() => {
  harness.handle.mockReset();
  harness.destroy.mockClear();
  harness.configs.length = 0;
});

afterEach(() => {
  for (const storage of stores.splice(0)) storage.close();
  vi.useRealTimers();
});

describe("S3 storage adapter", () => {
  it("leaves credentials and regional endpoint resolution to the SDK", () => {
    create();
    const [config] = harness.configs;
    expect(config).toMatchObject({
      region: options.region,
      maxAttempts: 3,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    expect(config).not.toHaveProperty("credentials");
    expect(config).not.toHaveProperty("endpoint");
    expect(config).not.toHaveProperty("forcePathStyle");
  });

  it("sends bytes to the regional bucket endpoint without changing the payload", async () => {
    response(200, { etag });
    const body = Buffer.from("%PDF-synthetic");
    const storage = create();

    await expect(storage.put({ key, body, contentType: "application/pdf" })).resolves.toEqual({
      key,
      contentType: "application/pdf",
      sizeBytes: body.byteLength,
      etag,
    });

    expect(request()).toMatchObject({
      method: "PUT",
      hostname,
      path: `/${key}`,
      headers: {
        "content-type": "application/pdf",
        "content-length": String(body.byteLength),
        "x-amz-security-token": harness.credentials.sessionToken,
      },
      body,
    });
    expect(request().headers).not.toHaveProperty("x-amz-checksum-crc32");
  });

  it("streams a stored object and preserves its metadata", async () => {
    response(200, { etag, "content-length": "5", "content-type": "audio/webm" }, "voice");
    const object = await create().get({ key: "voice/merchant-1/file-1.webm" });
    expect(object).toMatchObject({
      key: "voice/merchant-1/file-1.webm",
      sizeBytes: 5,
      contentType: "audio/webm",
      etag,
    });
    if (object === null) throw new Error("Expected a stored voice recording");
    expect(await read(object.body)).toBe("voice");
    expect(request().method).toBe("GET");
  });

  it("reads object metadata without downloading the object", async () => {
    response(200, {
      etag,
      "content-length": "0",
      "content-type": "application/pdf",
    });
    await expect(create().head({ key })).resolves.toEqual({
      key,
      sizeBytes: 0,
      contentType: "application/pdf",
      etag,
    });
    expect(request().method).toBe("HEAD");
  });

  it("provides a binary content type when the stored object has none", async () => {
    response(200, { etag, "content-length": "5" });
    await expect(create().head({ key })).resolves.toMatchObject({
      contentType: "application/octet-stream",
    });
  });

  it("deletes the requested object", async () => {
    response(204);
    await expect(create().delete({ key })).resolves.toBeUndefined();
    expect(request()).toMatchObject({
      method: "DELETE",
      hostname,
      path: `/${key}`,
    });
  });

  it("returns null for a missing object on GET", async () => {
    errorResponse(404, "NoSuchKey");
    await expect(create().get({ key })).resolves.toBeNull();
  });

  it("returns null for a missing object on HEAD", async () => {
    response(404);
    await expect(create().head({ key })).resolves.toBeNull();
  });

  it.each(["get", "head"] as const)("preserves a permission failure on %s", async (operation) => {
    errorResponse(403, "AccessDenied");
    await expect(create()[operation]({ key })).rejects.toMatchObject({
      $metadata: { httpStatusCode: 403 },
    });
  });

  it("does not treat a missing bucket as a missing object", async () => {
    errorResponse(404, "NoSuchBucket");
    await expect(create().get({ key })).rejects.toMatchObject({
      name: "NoSuchBucket",
    });
  });

  it("retries a transient failure with the same bytes and key", async () => {
    errorResponse(503, "ServiceUnavailable");
    response(200, { etag });
    const body = Buffer.from("synthetic PDF");
    await create().put({ key, body, contentType: "application/pdf" });
    expect(harness.handle).toHaveBeenCalledTimes(2);
    expect(request(0).path).toBe(request(1).path);
    expect(request(0).body).toEqual(request(1).body);
  });

  it("signs uploads with the MIME type and create-only condition bound into the signature", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-01T00:00:00.789Z"));
    const storage = create();
    const upload = await storage.signUpload({
      key,
      contentType: "application/pdf",
      expiresInSeconds: 300,
    });
    const url = new URL(upload.url);
    expect(upload).toMatchObject({
      method: "PUT",
      headers: { "Content-Type": "application/pdf", "If-None-Match": "*" },
      expiresAt: new Date("2030-01-01T00:05:00Z"),
    });
    expect(url.origin).toBe(`https://${hostname}`);
    expect(url.pathname).toBe(`/${key}`);
    expect(url.searchParams.get("X-Amz-Credential")).toBe(
      `${harness.credentials.accessKeyId}/20300101/${options.region}/s3/aws4_request`,
    );
    expect(url.searchParams.get("X-Amz-Security-Token")).toBe(harness.credentials.sessionToken);
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("content-type");
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("if-none-match");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(upload.url).not.toContain(harness.credentials.secretAccessKey);
    expect(upload.url.toLowerCase()).not.toContain("x-amz-checksum-crc32");
    const other = await storage.signUpload({
      key,
      contentType: "audio/webm",
      expiresInSeconds: 300,
    });
    expect(new URL(other.url).searchParams.get("X-Amz-Signature")).not.toBe(
      url.searchParams.get("X-Amz-Signature"),
    );
    expect(harness.handle).not.toHaveBeenCalled();
  });

  it("supports voice MIME types with codec parameters", async () => {
    const contentType = "audio/webm;codecs=opus";
    await expect(
      create().signUpload({
        key: "voice/merchant-1/file.webm",
        contentType,
        expiresInSeconds: 60,
      }),
    ).resolves.toMatchObject({ headers: { "Content-Type": contentType } });
  });

  it("signs downloads without requiring upload headers", async () => {
    const storage = create({ region: "eu-central-1", bucket: "atlas-downloads" });
    const download = await storage.signDownload({ key, expiresInSeconds: 60 });
    const url = new URL(download.url);
    expect(download).toMatchObject({ method: "GET", headers: {} });
    expect(url.origin).toBe("https://atlas-downloads.s3.eu-central-1.amazonaws.com");
    expect(url.pathname).toBe(`/${key}`);
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Amz-Security-Token")).toBe(harness.credentials.sessionToken);
    expect(download.url).not.toContain(harness.credentials.secretAccessKey);
    expect(harness.handle).not.toHaveBeenCalled();
  });

  it.each([1, 604_800])("accepts the URL lifetime boundary %s", async (expiresInSeconds) => {
    const signed = await create().signDownload({ key, expiresInSeconds });
    expect(new URL(signed.url).searchParams.get("X-Amz-Expires")).toBe(String(expiresInSeconds));
  });

  it.each([0, -1, 1.5, 604_801, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid URL lifetime %s",
    async (expiresInSeconds) => {
      const storage = create();
      await expect(storage.signDownload({ key, expiresInSeconds })).rejects.toMatchObject({
        code: "invalid_argument",
      });
      await expect(
        storage.signUpload({
          key,
          contentType: "application/pdf",
          expiresInSeconds,
        }),
      ).rejects.toMatchObject({ code: "invalid_argument" });
      expect(harness.handle).not.toHaveBeenCalled();
    },
  );

  it.each([
    "",
    "/file.pdf",
    "documents//file.pdf",
    "documents/./file.pdf",
    "documents/../file.pdf",
    "documents/",
    "documents\\file.pdf",
    "documents/file.pdf?x=1",
    "documents/\nfile.pdf",
    "a".repeat(1025),
  ])("rejects an unsafe object key %j", async (invalidKey) => {
    const storage = create();
    const calls = [
      storage.put({
        key: invalidKey,
        body: new Uint8Array(),
        contentType: "application/pdf",
      }),
      storage.get({ key: invalidKey }),
      storage.head({ key: invalidKey }),
      storage.delete({ key: invalidKey }),
      storage.signUpload({
        key: invalidKey,
        contentType: "application/pdf",
        expiresInSeconds: 60,
      }),
      storage.signDownload({ key: invalidKey, expiresInSeconds: 60 }),
    ];
    for (const call of calls)
      await expect(call).rejects.toMatchObject({ code: "invalid_argument" });
    expect(harness.handle).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "pdf",
    "application/pdf\r\nx-extra: injected",
    " application/pdf",
    "application/pdf ",
    `application/${"a".repeat(256)}`,
  ])("rejects an invalid content type %j", async (contentType) => {
    const storage = create();
    await expect(storage.put({ key, body: new Uint8Array(), contentType })).rejects.toMatchObject({
      code: "invalid_argument",
    });
    await expect(
      storage.signUpload({ key, contentType, expiresInSeconds: 60 }),
    ).rejects.toMatchObject({ code: "invalid_argument" });
    expect(harness.handle).not.toHaveBeenCalled();
  });

  it.each([
    { region: "" },
    { region: "auto" },
    { region: "EU-WEST-3" },
    { region: "eu-west-3a" },
    { bucket: "UPPERCASE" },
    { bucket: "ab" },
    { bucket: "a.b" },
    { timeoutMs: 0 },
    { timeoutMs: 0.5 },
    { timeoutMs: 120_001 },
  ])("rejects invalid client settings %j before creating a client", (overrides) => {
    expect(() => create(overrides)).toThrowError(
      expect.objectContaining({ code: "invalid_argument" }),
    );
    expect(harness.configs).toHaveLength(0);
  });

  it.each([
    { etag },
    { etag, "content-length": "-1" },
    { etag, "content-length": "1.5" },
    { etag, "content-length": "9007199254740992" },
    { "content-length": "5" },
  ])("rejects invalid metadata and releases an unread stream %j", async (headers) => {
    const body = response(200, headers, "voice");
    await expect(create().get({ key })).rejects.toBeInstanceOf(Error);
    expect(body.destroyed).toBe(true);
  });

  it("propagates a stream failure instead of returning partial data successfully", async () => {
    const failure = new Error("Synthetic body failure");
    const body = Readable.from(
      (async function* () {
        yield Buffer.from("part");
        throw failure;
      })(),
    );
    response(200, { etag, "content-length": "8" }, body);
    const object = await create().get({ key });
    if (object === null) throw new Error("Expected a stored object");
    await expect(read(object.body)).rejects.toBe(failure);
    expect(body.destroyed).toBe(true);
  });

  it("cancels a response stream after headers have arrived", async () => {
    const controller = new AbortController();
    const reason = new Error("Synthetic caller cancellation");
    const body = new Readable({ read() {} });
    response(200, { etag, "content-length": "10" }, body);
    const object = await create().get({ key, signal: controller.signal });
    if (object === null) throw new Error("Expected a stored object");
    controller.abort(reason);
    await expect(read(object.body)).rejects.toMatchObject({ name: "AbortError", cause: reason });
    expect(body.destroyed).toBe(true);
  });

  it("enforces the deadline while consuming a stalled response stream", async () => {
    const body = new Readable({ read() {} });
    response(200, { etag, "content-length": "10" }, body);
    const object = await create({ timeoutMs: 100 }).get({ key });
    if (object === null) throw new Error("Expected a stored object");
    await expect(read(object.body)).rejects.toMatchObject({
      name: "AbortError",
      cause: expect.objectContaining({ name: "TimeoutError" }),
    });
    expect(body.destroyed).toBe(true);
  });

  it("does no I/O for an already-aborted operation", async () => {
    const controller = new AbortController();
    const reason = new Error("Synthetic caller cancellation");
    controller.abort(reason);
    await expect(create().head({ key, signal: controller.signal })).rejects.toBe(reason);
    expect(harness.handle).not.toHaveBeenCalled();
  });

  it("forwards caller cancellation to an in-flight request", async () => {
    const controller = new AbortController();
    const reason = new Error("Synthetic caller cancellation");
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    harness.handle.mockImplementationOnce(
      (_request, { abortSignal }: { abortSignal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          started();
          abortSignal.addEventListener("abort", () => reject(abortSignal.reason), { once: true });
        }),
    );
    const pending = create().head({ key, signal: controller.signal });
    await ready;
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });

  it("bounds stalled operations with the configured deadline", async () => {
    let signal: AbortSignal | undefined;
    harness.handle.mockImplementationOnce(
      (_request, { abortSignal }: { abortSignal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal = abortSignal;
          abortSignal.addEventListener("abort", () => reject(abortSignal.reason), { once: true });
        }),
    );
    await expect(create({ timeoutMs: 100 }).head({ key })).rejects.toBeInstanceOf(Error);
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason.name).toBe("TimeoutError");
    expect(harness.handle).toHaveBeenCalledOnce();
  });

  it("closes once and rejects every operation after close", async () => {
    const storage = create();
    storage.close();
    storage.close();
    expect(harness.destroy).toHaveBeenCalledOnce();
    const calls = [
      storage.put({
        key,
        body: new Uint8Array(),
        contentType: "application/pdf",
      }),
      storage.get({ key }),
      storage.head({ key }),
      storage.delete({ key }),
      storage.signUpload({
        key,
        contentType: "application/pdf",
        expiresInSeconds: 60,
      }),
      storage.signDownload({ key, expiresInSeconds: 60 }),
    ];
    for (const call of calls) await expect(call).rejects.toMatchObject({ code: "invalid_state" });
    expect(harness.handle).not.toHaveBeenCalled();
  });
});
