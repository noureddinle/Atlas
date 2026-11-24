import { z } from "zod";
import { MerchantParamsSchema, PaginationQuerySchema, UuidSchema } from "../common/index.js";
import {
  StorageFileContentTypeSchema,
  StorageFileNameSchema,
  StorageFilePurposeSchema,
  StorageFileSizeSchema,
  StorageFileStatusSchema,
} from "./schemas.js";

export const StorageFileParamsSchema = MerchantParamsSchema.extend({ fileId: UuidSchema });
export type StorageFileParams = z.infer<typeof StorageFileParamsSchema>;

export const CreateStorageFileBodySchema = z.strictObject({
  purpose: StorageFilePurposeSchema.extract(["voice", "document"]),
  filename: StorageFileNameSchema,
  contentType: StorageFileContentTypeSchema,
  sizeBytes: StorageFileSizeSchema,
});
export type CreateStorageFileBody = z.infer<typeof CreateStorageFileBodySchema>;

export const ListStorageFilesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  purpose: StorageFilePurposeSchema.optional(),
  status: StorageFileStatusSchema.optional(),
});
export type ListStorageFilesQuery = z.infer<typeof ListStorageFilesQuerySchema>;
