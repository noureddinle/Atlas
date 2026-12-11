import { randomUUID } from "node:crypto";
import {
  type CreateStorageFileBody,
  CreateStorageFileBodySchema,
  type CreateStorageFileResponse,
  CreateStorageFileResponseSchema,
  type DeletedResponse,
  DeletedResponseSchema,
  type DeleteStorageObjectPayload,
  type IndexDocumentPayload,
  type StorageFileResponse,
  StorageFileResponseSchema,
  storageContract,
  UuidSchema,
} from "@atlas/contract";
import {
  completeStorageFile,
  createStorageFile,
  type DatabaseClient,
  type DatabaseTransaction,
  deleteStorageFile,
  failStorageFile,
  findActiveUserSessionById,
  findStorageFilePrivateById,
  queueDocumentIndex,
  StorageFileError,
  type StorageFilePrivate,
  withTransaction,
} from "@atlas/db";
import type { ObjectStorage } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import {
  executeExternalIdempotently,
  executeIdempotently,
  type IdempotencyResponseEncryption,
} from "../../idempotency/index.js";
import { type AuthContext, requireSessionPrincipal } from "../auth/identity/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../merchants/access/index.js";
import { toStorageFileDto } from "./mappers.js";

export interface StorageWriteServiceOptions {
  db: DatabaseClient;
  storage?: ObjectStorage;
  responseEncryption: IdempotencyResponseEncryption;
  enqueueDeletion(trx: DatabaseTransaction, payload: DeleteStorageObjectPayload): Promise<void>;
  enqueueIndexing?(trx: DatabaseTransaction, payload: IndexDocumentPayload): Promise<void>;
}

const UPLOAD_URL_TTL_SECONDS = 5 * 60;

function throwStorageFileError(error: unknown): never {
  if (error instanceof StorageFileError) {
    switch (error.code) {
      case "merchant_not_found":
      case "storage_file_not_found":
        throw new AppError("not_found", "File not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot upload files.");

      case "storage_file_not_pending":
        throw new AppError("conflict", "File is no longer pending.");
    }
  }

  throw error;
}

export function createStorageWriteService({
  db,
  storage,
  responseEncryption,
  enqueueDeletion,
  enqueueIndexing,
}: StorageWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateStorageFileBody,
    key: string,
  ): Promise<CreateStorageFileResponse> {
    const { user, session } = requireSessionPrincipal(context);
    const access = requireMerchantActor(context);
    const parsed = CreateStorageFileBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid file details.");
    }

    const input = parsed.data;
    const route = storageContract.create;

    try {
      return await executeIdempotently<CreateStorageFileResponse>({
        db,
        scope: { user_id: user.id },
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: CreateStorageFileResponseSchema,
        responseEncryption,

        authorize: async (trx) => {
          await authorizeMerchantWrite(trx, access, route.config.access);

          if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
            throw new AppError("unauthorized", "Authentication failed.");
          }
        },

        execute: async (trx) => {
          if (!storage) {
            throw new AppError("service_unavailable", "File storage is unavailable.");
          }

          const id = randomUUID();
          const objectKey = `merchants/${access.scope.merchant_id}/${input.purpose}/${id}`;

          const file = await createStorageFile(trx, {
            ...access.scope,
            actor: access.actor,
            id,
            created_by_user_id: user.id,
            purpose: input.purpose,
            object_key: objectKey,
            filename: input.filename,
            content_type: input.contentType,
            size_bytes: BigInt(input.sizeBytes),
          });

          const signed = await storage.signUpload({
            key: objectKey,
            contentType: input.contentType,
            expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
          });

          return CreateStorageFileResponseSchema.parse({
            file: toStorageFileDto(file),
            upload: {
              url: signed.url,
              method: signed.method,
              headers: signed.headers,
              expiresAt: signed.expiresAt.toISOString(),
            },
          });
        },
      });
    } catch (error) {
      throwStorageFileError(error);
    }
  }

  async function complete(
    context: AuthContext | null,
    fileId: string,
    key: string,
  ): Promise<StorageFileResponse> {
    const { user, session } = requireSessionPrincipal(context);
    const access = requireMerchantActor(context);
    const parsed = UuidSchema.safeParse(fileId);

    if (!parsed.success || parsed.data !== parsed.data.trim()) {
      throw new AppError("validation_error", "Invalid storage file identifier.");
    }

    const target = {
      ...access.scope,
      file_id: parsed.data.toLowerCase(),
    };

    const route = storageContract.complete;

    async function authorize(trx: DatabaseTransaction): Promise<void> {
      await authorizeMerchantWrite(trx, access, route.config.access);

      if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
        throw new AppError("unauthorized", "Authentication failed.");
      }
    }

    try {
      return await executeExternalIdempotently<StorageFileResponse, StorageFilePrivate>({
        db,
        scope: { user_id: user.id },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":fileId", target.file_id),
        body: {},
        responseCode: 200,
        responseSchema: StorageFileResponseSchema,
        authorize,

        prepare: async (trx) => {
          const file = await findStorageFilePrivateById(trx, target);

          if (!file || (file.purpose === "voice" && file.created_by_user_id !== user.id)) {
            throw new AppError("not_found", "File not found.");
          }

          if (file.purpose === "invoice") {
            throw new AppError("forbidden", "Invoice files are managed by invoicing.");
          }

          if (file.status === "failed") {
            throw new AppError("conflict", "File upload has failed.");
          }

          return file;
        },

        execute: async (file) => {
          if (!storage) {
            throw new AppError("service_unavailable", "File storage is unavailable.");
          }

          const metadata = await storage.head({ key: file.object_key });

          if (!metadata) {
            throw new AppError("conflict", "File upload has not completed.");
          }

          const matchesUpload =
            metadata.sizeBytes === Number(file.size_bytes) &&
            metadata.contentType === file.content_type;

          const updated = await withTransaction(db, async (trx) => {
            await authorize(trx);

            if (!matchesUpload) {
              return failStorageFile(trx, {
                ...target,
                actor: access.actor,
              });
            }

            const completed = await completeStorageFile(trx, {
              ...target,
              actor: access.actor,
              etag: metadata.etag,
            });

            if (
              enqueueIndexing &&
              completed.purpose === "document" &&
              (await queueDocumentIndex(trx, target))
            ) {
              await enqueueIndexing(trx, {
                version: 1,
                merchantId: target.merchant_id,
                fileId: target.file_id,
              });
            }

            return completed;
          });

          if (!matchesUpload) {
            throw new AppError(
              "validation_error",
              "Uploaded file does not match its declared size or content type.",
            );
          }

          return { file: toStorageFileDto(updated) };
        },
      });
    } catch (error) {
      throwStorageFileError(error);
    }
  }

  async function remove(
    context: AuthContext | null,
    fileId: string,
    key: string,
  ): Promise<DeletedResponse> {
    const { user, session } = requireSessionPrincipal(context);
    const access = requireMerchantActor(context);
    const parsed = UuidSchema.safeParse(fileId);

    if (!parsed.success || parsed.data !== parsed.data.trim()) {
      throw new AppError("validation_error", "Invalid storage file identifier.");
    }

    const target = {
      ...access.scope,
      file_id: parsed.data.toLowerCase(),
    };

    const route = storageContract.delete;

    try {
      return await executeIdempotently<DeletedResponse>({
        db,
        scope: { user_id: user.id },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":fileId", target.file_id),
        body: {},
        responseCode: 200,
        responseSchema: DeletedResponseSchema,

        authorize: async (trx) => {
          await authorizeMerchantWrite(trx, access, route.config.access);

          if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
            throw new AppError("unauthorized", "Authentication failed.");
          }
        },

        execute: async (trx) => {
          const file = await findStorageFilePrivateById(trx, target);

          if (!file || (file.purpose === "voice" && file.created_by_user_id !== user.id)) {
            throw new AppError("not_found", "File not found.");
          }

          if (file.purpose === "invoice") {
            throw new AppError("forbidden", "Invoice files are managed by invoicing.");
          }

          await deleteStorageFile(trx, {
            ...target,
            actor: access.actor,
          });

          await enqueueDeletion(trx, {
            version: 1,
            merchantId: file.merchant_id,
            fileId: file.id,
            objectKey: file.object_key,
          });

          return { deleted: true };
        },
      });
    } catch (error) {
      throwStorageFileError(error);
    }
  }

  return { create, complete, remove };
}

export type StorageWriteService = ReturnType<typeof createStorageWriteService>;
