import { z } from "zod";
import { HttpsUrlSchema, pageSchema, TimestampSchema } from "../common/index.js";
import { StorageFileContentTypeSchema, StorageFileSchema } from "./schemas.js";

export const StorageFileResponseSchema = z.strictObject({ file: StorageFileSchema });
export type StorageFileResponse = z.infer<typeof StorageFileResponseSchema>;

export const StorageFileListResponseSchema = pageSchema(StorageFileSchema);
export type StorageFileListResponse = z.infer<typeof StorageFileListResponseSchema>;

export const CreateStorageFileResponseSchema = z.strictObject({
  file: StorageFileSchema,
  upload: z.strictObject({
    url: HttpsUrlSchema,
    method: z.literal("PUT"),
    headers: z.strictObject({
      "Content-Type": StorageFileContentTypeSchema,
      "If-None-Match": z.literal("*"),
    }),
    expiresAt: TimestampSchema,
  }),
});
export type CreateStorageFileResponse = z.infer<typeof CreateStorageFileResponseSchema>;

export const StorageFileDownloadResponseSchema = z.strictObject({
  url: HttpsUrlSchema,
  method: z.literal("GET"),
  headers: z.strictObject({}),
  expiresAt: TimestampSchema,
});
export type StorageFileDownloadResponse = z.infer<typeof StorageFileDownloadResponseSchema>;
