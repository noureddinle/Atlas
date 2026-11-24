import { addAbortSignal, Readable } from "node:stream";
import { MIMEType } from "node:util";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  type HeadObjectCommandOutput,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { assertArgument, InfraError } from "../shared/errors.js";
import type { ObjectStorage, SignedStorageRequest, StoredObjectMetadata } from "./types.js";

export interface R2StorageOptions {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  timeoutMs?: number;
}

function assertKey(key: string): void {
  assertArgument(
    /^[A-Za-z0-9][A-Za-z0-9._/-]{0,1023}$/.test(key) &&
      key.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
    "Invalid storage key",
  );
}

function assertContentType(contentType: string): void {
  assertArgument(
    contentType.length <= 255 &&
      contentType === contentType.trim() &&
      /^[\x20-\x7E]+$/.test(contentType),
    "Invalid storage content type",
  );

  try {
    new MIMEType(contentType);
  } catch {
    throw new InfraError("invalid_argument", "Invalid storage content type");
  }
}

function isMissingObject(error: unknown): boolean {
  return (
    error instanceof S3ServiceException &&
    error.$metadata.httpStatusCode === 404 &&
    (error.name === "NoSuchKey" || error.name === "NotFound")
  );
}

function metadata(
  key: string,
  result: Pick<HeadObjectCommandOutput, "ContentLength" | "ContentType" | "ETag">,
): StoredObjectMetadata {
  if (
    result.ContentLength === undefined ||
    !Number.isSafeInteger(result.ContentLength) ||
    result.ContentLength < 0 ||
    !result.ETag
  ) {
    throw new InfraError("codec_error", "Invalid storage metadata");
  }

  return {
    key,
    contentType: result.ContentType || "application/octet-stream",
    sizeBytes: result.ContentLength,
    etag: result.ETag,
  };
}

export function createR2Storage(options: R2StorageOptions): ObjectStorage {
  assertArgument(/^[a-f0-9]{32}$/.test(options.accountId), "Invalid R2 account ID");

  assertArgument(
    /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(options.bucket),
    "Invalid R2 bucket name",
  );

  assertArgument(
    [options.accessKeyId, options.secretAccessKey].every((value) =>
      /^[\x21-\x7E]{1,256}$/.test(value),
    ),
    "Invalid R2 credentials",
  );

  const timeoutMs = options.timeoutMs ?? 30_000;

  assertArgument(
    Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 120_000,
    "Invalid storage timeout",
  );

  const bucket = options.bucket;
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${options.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
    },
    forcePathStyle: true,
    maxAttempts: 3,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  let closed = false;

  function assertOpen(): void {
    if (closed) {
      throw new InfraError("invalid_state", "Object storage is closed");
    }
  }

  function requestOptions(signal?: AbortSignal) {
    assertOpen();
    signal?.throwIfAborted();

    const deadline = AbortSignal.timeout(timeoutMs);

    return {
      abortSignal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    };
  }

  async function sign(
    command: GetObjectCommand | PutObjectCommand,
    method: "GET" | "PUT",
    expiresInSeconds: number,
    headers: Record<string, string>,
  ): Promise<SignedStorageRequest> {
    assertOpen();

    assertArgument(
      Number.isSafeInteger(expiresInSeconds) &&
        expiresInSeconds >= 1 &&
        expiresInSeconds <= 604_800,
      "Storage URL lifetime must be between 1 and 604800 seconds",
    );

    const signingDate = new Date(Math.floor(Date.now() / 1000) * 1000);

    const url = await getSignedUrl(client, command, {
      expiresIn: expiresInSeconds,
      signingDate,
      signableHeaders: new Set(
        Object.keys(headers).map((header) => header.toLowerCase()),
      ),
    });

    return {
      url,
      method,
      headers,
      expiresAt: new Date(signingDate.getTime() + expiresInSeconds * 1000),
    };
  }

  return {
    async put({ key, body, contentType, signal }) {
      assertKey(key);
      assertContentType(contentType);

      const result = await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentLength: body.byteLength,
        }),
        requestOptions(signal),
      );

      return metadata(key, {
        ContentLength: body.byteLength,
        ContentType: contentType,
        ETag: result.ETag,
      });
    },

    async get({ key, signal }) {
      assertKey(key);
      const request = requestOptions(signal);

      try {
        const result = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: key }),
          request,
        );

        const body = result.Body;

        if (!(body instanceof Readable)) {
          throw new InfraError("codec_error", "Invalid storage response body");
        }

        try {
          return {
            ...metadata(key, result),
            body: addAbortSignal(request.abortSignal, body),
          };
        } catch (error) {
          body.destroy();
          throw error;
        }
      } catch (error) {
        if (isMissingObject(error)) return null;
        throw error;
      }
    },

    async head({ key, signal }) {
      assertKey(key);

      try {
        const result = await client.send(
          new HeadObjectCommand({ Bucket: bucket, Key: key }),
          requestOptions(signal),
        );

        return metadata(key, result);
      } catch (error) {
        if (isMissingObject(error)) return null;
        throw error;
      }
    },

    async delete({ key, signal }) {
      assertKey(key);

      await client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: key }),
        requestOptions(signal),
      );
    },

    async signUpload({ key, contentType, expiresInSeconds }) {
      assertKey(key);
      assertContentType(contentType);

      return sign(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          IfNoneMatch: "*",
        }),
        "PUT",
        expiresInSeconds,
        {
          "Content-Type": contentType,
          "If-None-Match": "*",
        },
      );
    },

    async signDownload({ key, expiresInSeconds }) {
      assertKey(key);

      return sign(new GetObjectCommand({ Bucket: bucket, Key: key }), "GET", expiresInSeconds, {});
    },

    close() {
      if (closed) return;

      closed = true;
      client.destroy();
    },
  };
}
